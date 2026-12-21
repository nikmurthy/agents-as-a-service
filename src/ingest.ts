import { checkLocationCap } from "./locations.js";
import type { Db } from "./db.js";
import { one, withTenant } from "./db.js";
import type { InboundMessage } from "./types.js";
import { maskIdentifiers, tagData } from "./privacy.js";
import { audit } from "./audit.js";
import { enqueue } from "./jobs/queue.js";

/**
 * Every channel ends here. Stores the message once (de-duplicated on the source id), matches the person
 * across channels by email or phone, attaches it to their open conversation, and queues it for the agents.
 */
export async function ingest(tenantId: string, m: InboundMessage, locationId?: string | null): Promise<string | undefined> {
  const messageId = await withTenant(tenantId, async (db) => {
    if (await one(db, "select 1 from messages where direction = 'in' and channel = $1 and channel_message_id = $2", [m.channel, m.channelMessageId])) {
      return undefined; // already have it (webhooks and Checkatrade can resend)
    }
    const tenant = await one<{ pack: string }>(db, "select pack from tenants where id = $1", [tenantId]);
    const contactId = await matchOrCreateContact(db, m);
    // "Ignore this person" (e.g. a friend messaging the owner's one WhatsApp number): nothing is stored or answered.
    if (await one(db, "select 1 from contacts where id = $1 and ignored_at is not null", [contactId])) return undefined;
    const conversationId = await openConversation(db, contactId, m, locationId ?? null);
    const tags = tagData(m, tenant!.pack);
    // Identifiers nobody needs us to keep (NHS, National Insurance, card or bank numbers, dates of birth, record
    // numbers) are masked before anything is stored, so they're never in the database, a backup or the AI.
    const text = maskIdentifiers(m.text);
    const subject = m.subject == null ? null : maskIdentifiers(m.subject);
    const structured = m.structured ? Object.fromEntries(Object.entries(m.structured).map(([k, v]) => [k, maskIdentifiers(String(v))])) : null;
    const masked = text !== m.text || subject !== (m.subject ?? null) || JSON.stringify(structured) !== JSON.stringify(m.structured ?? null);
    const row = await one<{ id: string }>(db,
      `insert into messages (tenant_id, conversation_id, direction, channel, channel_message_id, subject, body, structured, attachments, from_name, data_tags, received_at)
       values (app_current_tenant(), $1, 'in', $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
      [conversationId, m.channel, m.channelMessageId, subject, text, structured,
       m.attachments ? JSON.stringify(m.attachments) : null, m.from.name ?? null, tags, m.receivedAt]);
    await audit(db, { tenantId, actor: "system", action: "message.received", entity: "message", entityId: row!.id, detail: { channel: m.channel, tags, ...(masked ? { identifiersRemoved: true } : {}) } });
    return row!.id;
  });
  if (messageId) await enqueue("process_inbound", { tenantId, messageId }, { jobKey: `inbound:${messageId}` });
  return messageId;
}

async function matchOrCreateContact(db: Db, m: InboundMessage): Promise<string> {
  const ids: [string, string][] = [];
  if (m.from.email) ids.push(["email", m.from.email]);
  if (m.from.phone) ids.push(["phone", m.from.phone]);
  if (m.from.facebook) ids.push(["facebook", m.from.facebook]);
  if (m.from.instagram) ids.push(["instagram", m.from.instagram]);
  const attach = async (contactId: string) => {
    for (const [kind, value] of ids) {
      await db.query("insert into contact_identities (tenant_id, contact_id, kind, value) values (app_current_tenant(), $1, $2, $3) on conflict do nothing", [contactId, kind, value]);
    }
    if (m.from.name) await db.query("update contacts set name = coalesce(name, $2) where id = $1", [contactId, m.from.name]);
    return contactId;
  };
  for (const [kind, value] of ids) {
    const found = await one<{ contact_id: string }>(db, "select contact_id from contact_identities where kind = $1 and value = $2", [kind, value]);
    if (found) return attach(found.contact_id);
  }
  // Checkatrade's "new message" emails often carry no contact details: the job reference links them to the lead.
  const ref = m.channel === "checkatrade" ? m.structured?.["Job reference"] : undefined;
  if (ref) {
    const lead = await one<{ contact_id: string }>(db,
      `select c.contact_id from messages p join conversations c on c.id = p.conversation_id
       where p.channel = 'checkatrade' and p.direction = 'in' and p.structured->>'Job reference' = $1 order by p.received_at desc limit 1`, [ref]);
    if (lead) return attach(lead.contact_id);
  }
  const c = await one<{ id: string }>(db, "insert into contacts (tenant_id, name) values (app_current_tenant(), $1) returning id", [m.from.name ?? null]);
  return attach(c!.id);
}

/** A new conversation goes to the location of the channel it came in on; none given means the default (set by the database). */
async function openConversation(db: Db, contactId: string, m: InboundMessage, locationId: string | null): Promise<string> {
  const existing = await one<{ id: string }>(db,
    "select id from conversations where contact_id = $1 and status = 'open' and coalesce(last_inbound_at, created_at) > now() - interval '30 days' order by created_at desc limit 1",
    [contactId]);
  const windowCloses = m.channel === "whatsapp" ? new Date(Date.parse(m.receivedAt) + 24 * 3600_000) : null;
  const dmCloses = m.channel === "facebook" || m.channel === "instagram" ? new Date(Date.parse(m.receivedAt) + 24 * 3600_000) : null;
  const thread = m.email ? JSON.stringify({ ...m.email, subject: m.subject }) : null;
  if (existing) {
    await db.query(
      `update conversations set last_inbound_at = $2,
         whatsapp_window_closes_at = coalesce($3, whatsapp_window_closes_at),
         email_thread = coalesce($4::jsonb, email_thread), dm_window_closes_at = coalesce($5, dm_window_closes_at) where id = $1`,
      [existing.id, m.receivedAt, windowCloses, thread, dmCloses]);
    return existing.id;
  }
  // A location that has been switched off takes no new enquiries: they go to the main location (null = the default).
  const open = locationId && (await one(db, "select 1 from locations where id = $1 and active", [locationId])) ? locationId : null;
  const c = await one<{ id: string; tenant_id: string; location_id: string }>(db,
    "insert into conversations (tenant_id, contact_id, last_inbound_at, whatsapp_window_closes_at, email_thread, dm_window_closes_at, location_id) values (app_current_tenant(), $1, $2, $3, $4, $5, $6) returning id, tenant_id, location_id",
    [contactId, m.receivedAt, windowCloses, thread, dmCloses, open]);
  // A location with a monthly cap: the enquiry past it is flagged, nothing is stopped. The business total still drives the allowance.
  const tz = (await one<{ tz: string }>(db, "select coalesce(nullif(settings->>'timezone', ''), 'Europe/London') as tz from tenants where id = app_current_tenant()"))?.tz;
  await checkLocationCap(db, c!.tenant_id, c!.id, c!.location_id, tz);
  return c!.id;
}
