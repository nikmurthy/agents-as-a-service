import type { Db } from "./db.js";
import { many, one, withTenant } from "./db.js";
import { decryptJson, encryptJson } from "./crypto.js";
import { clients } from "./integrations/index.js";
import { BookingSystemError } from "./integrations/booking.js";
import type { JobberTokens } from "./integrations/jobber.js";
import type { WorkableCreds } from "./integrations/workable.js";
import { connectionProblem, personFor } from "./booking-systems.js";
import { audit } from "./audit.js";
import { enqueue } from "./jobs/queue.js";
import { env } from "./env.js";
import { sign } from "./crypto.js";

// Job and candidate systems: a person who gets in touch is added to the business's own system, once.
// Jobber (trades): a client plus a request for each new enquiry, automatically unless the owner turns that off.
// Workable (recruitment): a candidate on the chosen job, when the owner taps "Add to Workable" (not every enquirer is a candidate).

export const LEAD_KINDS = ["jobber", "workable"] as const;
export type LeadKind = typeof LEAD_KINDS[number];
const NAMES: Record<LeadKind, string> = { jobber: "Jobber", workable: "Workable" };

export const jobberConnectLink = (tenantId: string) =>
  `${env.publicBaseUrl}/connect/jobber?s=${encodeURIComponent(sign({ t: tenantId, exp: Math.floor(Date.now() / 1000) + 7 * 86400 }))}`;
export const jobberRedirectUri = () => `${env.publicBaseUrl}/oauth/jobber/callback`;

/** Saves the owner's Jobber sign-in (from the OAuth callback). */
export async function connectJobber(tenantId: string, tokens: JobberTokens, actor: string): Promise<string> {
  const acct = await clients.jobber.account(tokens.access_token);
  await withTenant(tenantId, async (db) => {
    const row = await one<{ id: string }>(db,
      `insert into channel_connections (tenant_id, kind, external_id, label, secret_ciphertext, config)
       values (app_current_tenant(), 'jobber', $1, $2, $3, '{"auto": true}')
       on conflict (kind, external_id) do update set label = excluded.label, secret_ciphertext = excluded.secret_ciphertext, status = 'active', last_error = null
       returning id`, [acct.id, acct.name, encryptJson(tokens)]);
    await audit(db, { tenantId, actor, action: "jobber.connected", entity: "connection", entityId: row!.id });
  });
  return acct.name;
}

/** Connects Workable after checking the token by reading the open jobs. */
export async function connectWorkable(tenantId: string, creds: WorkableCreds, jobShortcode: string | undefined, actor: string) {
  const jobs = await clients.workable.jobs(creds);
  const job = jobShortcode ? jobs.find((j) => j.shortcode === jobShortcode) : jobs.length === 1 ? jobs[0] : undefined;
  if (!job) {
    if (!jobs.length) throw new BookingSystemError("This Workable account has no published jobs.");
    throw new BookingSystemError(`Choose the job to add people to: ${jobs.map((j) => `${j.title} (${j.shortcode})`).join(", ")}.`);
  }
  return withTenant(tenantId, async (db) => {
    const row = await one<{ id: string }>(db,
      `insert into channel_connections (tenant_id, kind, external_id, label, secret_ciphertext, config)
       values (app_current_tenant(), 'workable', $1, $2, $3, $4)
       on conflict (kind, external_id) do update set label = excluded.label, secret_ciphertext = excluded.secret_ciphertext, config = excluded.config, status = 'active', last_error = null
       returning id`, [`${creds.subdomain}:${job.shortcode}`, `${creds.subdomain} – ${job.title}`, encryptJson(creds), { jobShortcode: job.shortcode, jobTitle: job.title }]);
    await audit(db, { tenantId, actor, action: "workable.connected", entity: "connection", entityId: row!.id });
    return { id: row!.id, job: job.title };
  });
}

/** Connections that take new enquiries automatically (Jobber, unless the owner turned it off). */
export async function leadPushFor(db: Db): Promise<string[]> {
  return (await many<{ id: string }>(db, "select id from channel_connections where kind = 'jobber' and status = 'active' and coalesce((config->>'auto')::boolean, true)")).map((r) => r.id);
}

export async function queueLeadPush(tenantId: string, connId: string, conversationId: string) {
  await enqueue("push_lead", { tenantId, connId, conversationId }, { jobKey: `push:${connId}:${conversationId}`, maxAttempts: 3 });
}

async function jobberToken(db: Db, conn: { id: string; secret_ciphertext: string }): Promise<string> {
  let t = decryptJson<JobberTokens>(conn.secret_ciphertext);
  if (t.expires_at < Date.now() + 30_000) {
    t = await clients.jobber.refresh(t);
    await db.query("update channel_connections set secret_ciphertext = $2 where id = $1", [conn.id, encryptJson(t)]);
  }
  return t.access_token;
}

const recorded = (db: Db, connId: string, entity: string, entityId: string) =>
  one<{ external_id: string }>(db, "select external_id from external_records where connection_id = $1 and entity = $2 and entity_id = $3", [connId, entity, entityId]);
const record = (db: Db, connId: string, entity: string, entityId: string, externalId: string) =>
  db.query("insert into external_records (tenant_id, connection_id, entity, entity_id, external_id) values (app_current_tenant(), $1, $2, $3, $4) on conflict do nothing",
    [connId, entity, entityId, externalId]);

/**
 * Adds the person behind a conversation to Jobber or Workable. Never twice: what was made is remembered.
 * When the system says no, returns the reason as `problem` (not thrown, so the audit entry and the note on the
 * connection are kept).
 */
export async function pushLead(db: Db, connId: string, conversationId: string, actor: string): Promise<{ added: boolean; system: string; problem?: string }> {
  const conn = await one<{ id: string; tenant_id: string; kind: LeadKind; status: string; secret_ciphertext: string; config: any }>(db,
    "select id, tenant_id, kind, status, secret_ciphertext, config from channel_connections where id = $1 and kind = any($2)", [connId, LEAD_KINDS]);
  if (!conn || conn.status === "disconnected") throw new BookingSystemError("That connection isn't active.");
  const conv = await one<{ contact_id: string }>(db, "select contact_id from conversations where id = $1", [conversationId]);
  if (!conv) throw new BookingSystemError("Conversation not found.");
  const person = await personFor(db, conv.contact_id);
  const system = NAMES[conn.kind];
  try {
    if (conn.kind === "jobber") {
      if (await recorded(db, connId, "conversation", conversationId)) return { added: false, system };
      const token = await jobberToken(db, conn);
      let clientId = (await recorded(db, connId, "contact", conv.contact_id))?.external_id;
      if (!clientId) {
        clientId = (await clients.jobber.createClient(token, person)).id;
        await record(db, connId, "contact", conv.contact_id, clientId);
      }
      const req = await clients.jobber.createRequest(token, clientId, "New enquiry from HeyWorkBot");
      await record(db, connId, "conversation", conversationId, req.id);
    } else {
      if (await recorded(db, connId, "contact", conv.contact_id)) return { added: false, system };
      const creds = decryptJson<WorkableCreds>(conn.secret_ciphertext);
      const c = await clients.workable.addCandidate(creds, conn.config.jobShortcode, person);
      await record(db, connId, "contact", conv.contact_id, c.id);
    }
  } catch (e: any) {
    const message = e instanceof BookingSystemError ? e.message : `${system} didn't accept it.`;
    await audit(db, { tenantId: conn.tenant_id, actor, action: "lead.push_failed", entity: "conversation", entityId: conversationId, detail: { system: conn.kind } });
    await connectionProblem(db, connId, message);
    return { added: false, system, problem: message };
  }
  await audit(db, { tenantId: conn.tenant_id, actor, action: "lead.pushed", entity: "conversation", entityId: conversationId, detail: { system: conn.kind } });
  return { added: true, system };
}
