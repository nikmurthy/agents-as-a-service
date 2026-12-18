import type { Db } from "./db.js";
import { many, one } from "./db.js";
import { audit } from "./audit.js";
import { env } from "./env.js";
import { clients } from "./integrations/index.js";
import type { SendProblem } from "./send-errors.js";

const NAME: Record<string, string> = { whatsapp: "WhatsApp", facebook_page: "Facebook Messenger", instagram: "Instagram" };

/**
 * A channel's connection has been rejected (expired token, restricted account). Marks it as "error" so the home page says so
 * and nothing else tries to send through it, and emails the owner once. Only the first failure alerts: a connection that is
 * already in error stays quiet until it is reconnected.
 */
export async function breakConnection(db: Db, tenantId: string, kind: string, problem: SendProblem): Promise<void> {
  const conn = await one<{ id: string }>(db,
    "update channel_connections set status = 'error', last_error = $2 where kind = $1 and status = 'active' returning id", [kind, problem.title]);
  if (!conn) return;
  await audit(db, { tenantId, actor: "system", action: "connection.broken", entity: "connection", entityId: conn.id, detail: { kind, problem: problem.kind, title: problem.title } });

  if (!env.emailReady) return;
  const owners = await many<{ email: string; name: string }>(db, "select email, name from tenant_members where role = 'owner' and email is not null");
  const what = NAME[kind] ?? "A connection";
  for (const o of owners) {
    const first = String(o.name ?? "").split(" ")[0] || "there";
    const text = `Hi ${first},\n\nYour ${what} connection has stopped working: ${problem.title}.\n\nUntil it's fixed, replies can't be sent that way, and any that fail are kept so you can send them yourself.\n\nTo fix it, open HeyWorkBot, go to Connections and reconnect ${what}: ${env.publicBaseUrl}/app/\n\nHeyWorkBot`;
    const html = `<p>Hi ${esc(first)},</p><p>Your ${esc(what)} connection has stopped working: ${esc(problem.title)}.</p><p>Until it's fixed, replies can't be sent that way, and any that fail are kept so you can send them yourself.</p><p>To fix it, <a href="${esc(env.publicBaseUrl)}/app/">open HeyWorkBot</a>, go to Connections and reconnect ${esc(what)}.</p><p>HeyWorkBot</p>`;
    try { await clients.email.send({ to: o.email, subject: `${what} has stopped working`, text, html }); }
    catch (e: any) { console.warn("Couldn't email the connection alert:", String(e?.message ?? e).slice(0, 120)); }
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
