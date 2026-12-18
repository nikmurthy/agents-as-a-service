import { one, many, withAdmin, withTenant } from "./db.js";
import { audit } from "./audit.js";

// Demo data: made-up customers, conversations, replies, bookings and an audit trail, so a business can be shown to someone
// without waiting for real enquiries. Everything made here is marked (contacts.demo, connections with status 'demo'):
//  - sending to a demo customer is pretended by the outbox, so nothing can reach a real person or number;
//  - demo connections look connected on the Connections page but are never read from or sent through;
//  - reports leave demo customers out.
// Running it again clears the old demo data first, so the times stay fresh. `removeDemoData` takes it all away.

const H = 3600e3;
const ago = (hours: number) => new Date(Date.now() - hours * H);
const ahead = (hours: number) => new Date(Date.now() + hours * H);

type Person = {
  name: string; channel: "email" | "whatsapp"; id: string; said: string; at: number;
  /** pending = waiting for the owner; flagged = pending but needs a closer look; sent = already replied */
  state: "pending" | "flagged" | "sent";
  reply: string;
  authorship?: "agent" | "agent_edited";
  attention?: string;
  hold?: { service: string; inHours: number; status: "held" | "confirmed" };
};

const CAST: Person[] = [
  { name: "Tom Harris", channel: "whatsapp", id: "+447700900101", at: 1.5, state: "pending",
    said: "Hi, can you quote for laying laminate in a living room, about 4m by 5m? We can clear it any day next week.",
    reply: "Hi Tom, thanks for getting in touch. Yes, I can do that. To give you a proper price I'd like to see the room first. I could pop round on Tuesday at 10:00 or Wednesday at 14:00. Which suits you best?",
    hold: { service: "Quote visit", inHours: 30, status: "held" } },
  { name: "Priya Example", channel: "email", id: "priya.example@example.com", at: 4, state: "pending",
    said: "How much do you charge to fit an outside tap?",
    reply: "Hi Priya, thanks for asking. Fitting an outside tap is usually a short job, so I charge a fixed price once I know your set-up. Could you send a photo of where the pipe comes out, and tell me if there's an outside wall socket nearby? Then I can give you an exact price." },
  { name: "Dan Pretend", channel: "email", id: "dan.pretend@example.com", at: 6, state: "flagged",
    said: "The floor you fitted last week is already lifting at the edge by the door. I'm really not happy about this.",
    reply: "Hi Dan, I'm sorry to hear that, and thank you for letting me know. I'd like to see it for myself. Could I come round and have a look? I'm free Thursday morning or Friday afternoon.",
    attention: "This looks like a complaint, so it needs your eye before anything is sent." },
  { name: "Kit Pretend", channel: "whatsapp", id: "+447700900102", at: 27, state: "sent", authorship: "agent",
    said: "Thanks for coming out yesterday, all working now!",
    reply: "That's great to hear, Kit, thank you for letting me know. If anything else comes up, just message me here." },
  { name: "Lena Sample", channel: "email", id: "lena.sample@example.com", at: 30, state: "sent", authorship: "agent_edited",
    said: "Could you do a boiler service on Thursday morning? Anything around 10 is good for me.",
    reply: "Hi Lena, yes, Thursday at 10:00 works. I've put it in my diary. It takes about an hour, so please make sure I can get to the boiler. See you then.",
    hold: { service: "Boiler service", inHours: 52, status: "confirmed" } },
  { name: "Sam Test", channel: "email", id: "sam.test@example.com", at: 52, state: "sent", authorship: "agent",
    said: "Hi, my boiler's making a banging noise when the heating comes on. Could someone take a look this week?",
    reply: "Hi Sam, sorry to hear that. A banging noise is usually something we can sort quickly, but I'd like to look at it. I can come on Friday at 09:00. Does that work?",
    hold: { service: "Boiler check", inHours: 78, status: "confirmed" } },
];

const DEMO_CONNECTIONS: { kind: string; label: string }[] = [
  { kind: "gmail", label: "Demo Gmail (nothing is read or sent)" },
  { kind: "google_calendar", label: "Demo Google Calendar (nothing is read or booked)" },
  { kind: "whatsapp", label: "Demo WhatsApp (nothing is sent)" },
];

/** Removes everything made by seedDemoData. Real customers, real connections and real data are never touched. */
export async function removeDemoData(tenantId: string): Promise<{ customers: number; connections: number }> {
  const out = await withTenant(tenantId, async (db) => {
    await db.query("delete from holds where contact_id in (select id from contacts where demo)");
    const c = await db.query("delete from contacts where demo");
    const k = await db.query("delete from channel_connections where status = 'demo'");
    return { customers: c.rowCount ?? 0, connections: k.rowCount ?? 0 };
  });
  // The audit log is append-only for businesses; if the platform role may tidy its demo lines, it does.
  try { await withAdmin((db) => db.query("delete from audit_log where tenant_id = $1 and detail->>'demo' = 'true'", [tenantId])); }
  catch { /* leave them: they only name a demo customer */ }
  return out;
}

export async function seedDemoData(tenantId: string): Promise<{ customers: number; connections: number; pending: number }> {
  await removeDemoData(tenantId);
  return withTenant(tenantId, async (db) => {
    const owner = await one<{ id: string }>(db, "select id from tenant_members where role = 'owner' order by created_at limit 1");
    const log = (actor: string, action: string, at: Date, entity?: string, entityId?: string, detail: Record<string, unknown> = {}) =>
      db.query("insert into audit_log (tenant_id, actor, action, entity, entity_id, detail, at) values (app_current_tenant(), $1, $2, $3, $4, $5, $6)",
        [actor, action, entity ?? null, entityId ?? null, { ...detail, demo: true }, at]);
    const who = owner ? `member:${owner.id}` : "admin";
    let pending = 0;

    for (const p of CAST) {
      const c = await one<{ id: string }>(db, "insert into contacts (tenant_id, name, demo, created_at) values (app_current_tenant(), $1, true, $2) returning id", [p.name, ago(p.at)]);
      await db.query("insert into contact_identities (tenant_id, contact_id, kind, value) values (app_current_tenant(), $1, $2, $3)",
        [c!.id, p.channel === "email" ? "email" : "phone", p.id]);
      const v = await one<{ id: string }>(db,
        `insert into conversations (tenant_id, contact_id, last_inbound_at, whatsapp_window_closes_at, created_at)
         values (app_current_tenant(), $1, $2, $3, $2) returning id`,
        [c!.id, ago(p.at), p.channel === "whatsapp" ? new Date(ago(p.at).getTime() + 24 * H) : null]);
      const m = await one<{ id: string }>(db,
        `insert into messages (tenant_id, conversation_id, direction, channel, body, from_name, received_at)
         values (app_current_tenant(), $1, 'in', $2, $3, $4, $5) returning id`, [v!.id, p.channel, p.said, p.name, ago(p.at)]);
      await log("system", "message.received", ago(p.at), "message", m!.id, { channel: p.channel });

      const sent = p.state === "sent";
      const d = await one<{ id: string }>(db,
        `insert into drafts (tenant_id, conversation_id, reply_route, body, original_body, status, needs_attention, attention_reason, review, decided_by, decided_at, created_at)
         values (app_current_tenant(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
        [v!.id, p.channel, p.reply,
         p.authorship === "agent_edited" ? p.reply.replace("I've put it in my diary. ", "") : p.reply,
         sent ? "sent" : "pending_approval", p.state === "flagged", p.attention ?? null,
         { pass: p.state !== "flagged", notes: [] },
         sent ? owner?.id ?? null : null, sent ? ago(p.at - 0.4) : null, ago(p.at - 0.1)]);
      if (!sent) {
        pending++;
        if (owner) await db.query("insert into approval_requests (tenant_id, draft_id, member_id, state) values (app_current_tenant(), $1, $2, 'sent')", [d!.id, owner.id]);
        await log("system", p.state === "flagged" ? "run.needs_attention" : "run.ready_for_approval", ago(p.at - 0.1), "draft", d!.id);
      } else {
        const edited = p.authorship === "agent_edited";
        await db.query(
          `insert into messages (tenant_id, conversation_id, direction, channel, body, received_at, authorship, draft_id, approved_by, edit_ratio)
           values (app_current_tenant(), $1, 'out', $2, $3, $4, $5, $6, $7, $8)`,
          [v!.id, p.channel, p.reply, ago(p.at - 0.4), p.authorship, d!.id, owner?.id ?? null, edited ? 0.12 : null]);
        await log(who, edited ? "draft.edited_and_approved" : "draft.approved", ago(p.at - 0.4), "draft", d!.id);
        await log("system", "reply.sent", ago(p.at - 0.4), "draft", d!.id, { route: p.channel, authorship: p.authorship, ...(edited ? { editedPct: 12 } : {}) });
      }

      if (p.hold) {
        const start = ahead(p.hold.inHours), end = new Date(start.getTime() + (p.hold.service === "Quote visit" ? 1 : 1.5) * H);
        const h = await one<{ id: string }>(db,
          `insert into holds (tenant_id, conversation_id, contact_id, service, start_at, end_at, status, expires_at, created_at)
           values (app_current_tenant(), $1, $2, $3, $4, $5, $6, $7, $8) returning id`,
          [v!.id, c!.id, p.hold.service, start, end, p.hold.status, p.hold.status === "held" ? ahead(40) : null, ago(p.at - 0.1)]);
        await log("system", p.hold.status === "held" ? "booking.held" : "booking.confirmed", ago(p.at - 0.1), "hold", h!.id);
      }
    }

    // Demo connections, only for kinds this business doesn't already have: a real connection is never doubled or hidden.
    let connections = 0;
    for (const k of DEMO_CONNECTIONS) {
      if (await one(db, "select 1 from channel_connections where kind = $1 and status <> 'disconnected'", [k.kind])) continue;
      await db.query(
        `insert into channel_connections (tenant_id, kind, external_id, label, status, config)
         values (app_current_tenant(), $1, $2, $3, 'demo', '{"demo": true}')`, [k.kind, `demo-${k.kind}`, k.label]);
      connections++;
    }
    await audit(db, { tenantId, actor: "admin", action: "tenant.demo_data_added", detail: { customers: CAST.length } });
    return { customers: CAST.length, connections, pending };
  });
}
