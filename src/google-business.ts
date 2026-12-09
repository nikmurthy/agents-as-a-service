import type { Db } from "./db.js";
import { one, withTenant } from "./db.js";
import { env } from "./env.js";
import { decryptJson, encryptJson, sign } from "./crypto.js";
import { audit } from "./audit.js";
import { clients } from "./integrations/index.js";
import type { GoogleTokens } from "./integrations/google.js";
import { runAgent } from "./agents/runner.js";
import { maskForModel } from "./privacy.js";
import { approveOrAsk, type NextStep } from "./automation.js";
import type { AgentDefinition, RunEvent, Tenant } from "./types.js";
import type { Connection } from "./connections.js";

// Google Business Profile for the marketing assistant: new reviews become reply drafts. Replies are public, so
// they go through the usual approval. Only replies to 4 and 5 star reviews can ever be sent automatically
// (if the owner chooses); anything lower, or anything the agent flags, always comes to the owner.

export const googleBusinessConnectLink = (tenantId: string) =>
  `${env.publicBaseUrl}/connect/google-business?s=${encodeURIComponent(sign({ t: tenantId, exp: Math.floor(Date.now() / 1000) + 7 * 86400 }))}`;
export const googleBusinessRedirectUri = () => `${env.publicBaseUrl}/oauth/google-business/callback`;

/** Saves the owner's sign-in. Uses the first location on the account; most small businesses have one. */
export async function connectGoogleBusiness(tenantId: string, tokens: GoogleTokens, actor: string): Promise<{ title: string; others: number }> {
  const locs = await clients.googleBusiness.locations(tokens.access_token);
  if (!locs.length) throw new Error("No Business Profile found on that Google account");
  const loc = locs[0];
  await withTenant(tenantId, async (db) => {
    const row = await one<{ id: string }>(db,
      `insert into channel_connections (tenant_id, kind, external_id, label, secret_ciphertext, config)
       values (app_current_tenant(), 'google_business', $1, $2, $3, $4)
       on conflict (kind, external_id) do update set label = excluded.label, secret_ciphertext = excluded.secret_ciphertext, config = excluded.config, status = 'active', last_error = null
       returning id`, [`${tenantId}:${loc.location}`, loc.title || "Google Business Profile", encryptJson(tokens), { account: loc.account, location: loc.location }]);
    await audit(db, { tenantId, actor, action: "google_business.connected", entity: "connection", entityId: row!.id, detail: {} });
  });
  return { title: loc.title, others: locs.length - 1 };
}

export const googleBusinessConnection = (db: Db) =>
  one<Connection>(db, "select * from channel_connections where kind = 'google_business' and status = 'active' order by created_at limit 1");

export async function googleBusinessToken(db: Db, conn: Connection): Promise<string> {
  let t = decryptJson<GoogleTokens>(conn.secret_ciphertext!);
  if (t.expires_at < Date.now() + 30_000) {
    try {
      t = await clients.google.refresh(t);
    } catch (e: any) {
      await db.query("update channel_connections set status = 'error', last_error = $2 where id = $1", [conn.id, String(e.message).slice(0, 300)]);
      throw e;
    }
    await db.query("update channel_connections set secret_ciphertext = $2 where id = $1", [conn.id, encryptJson(t)]);
  }
  return t.access_token;
}

const MAX_PER_RUN = 10;

/** New, unanswered reviews from the last 60 days: each gets a conversation and a reply draft. */
export async function draftReviewReplies(db: Db, tenant: Tenant, agent: AgentDefinition, now: Date, events: RunEvent[]):
  Promise<{ made: number; forYou: number; next: (NextStep | undefined)[]; place: string } | undefined> {
  const conn = await googleBusinessConnection(db);
  if (!conn) return undefined;
  const token = await googleBusinessToken(db, conn);
  const reviews = await clients.googleBusiness.reviews(token, conn.config);
  const out = { made: 0, forYou: 0, next: [] as (NextStep | undefined)[], place: (conn as any).label as string };
  const cutoff = now.getTime() - 60 * 86_400_000;
  for (const r of reviews) {
    if (out.made >= MAX_PER_RUN) break;
    if (r.replied || Date.parse(r.createdAt) < cutoff) continue;
    if (await one(db, "select 1 from google_reviews where review_name = $1", [r.name])) continue;

    const ct = await one<{ id: string }>(db, "insert into contacts (tenant_id, name) values (app_current_tenant(), $1) returning id", [r.reviewer || null]);
    const conv = await one<{ id: string }>(db, "insert into conversations (tenant_id, contact_id, last_inbound_at) values (app_current_tenant(), $1, $2) returning id", [ct!.id, r.createdAt]);
    await db.query(
      `insert into messages (tenant_id, conversation_id, direction, channel, channel_message_id, body, received_at, structured)
       values (app_current_tenant(), $1, 'in', 'google_review', $2, $3, $4, $5)`,
      [conv!.id, r.name, r.comment || "(A star rating with no written review)", r.createdAt, { Stars: `${r.stars} out of 5` }]);

    const first = r.reviewer.trim().split(/\s+/)[0] || null;
    const ai = await runAgent<{ reply: string; needsOwner: boolean; why?: string }>(agent,
      { reviewer: first, stars: r.stars, review: maskForModel(r.comment, { names: [r.reviewer] }) },
      { db, tenant, conversationId: conv!.id, contactId: ct!.id, now }, events);

    // Code decides: only good reviews the agent is happy with can be automated.
    const low = r.stars > 0 && r.stars <= 3;
    const forYou = low || ai.needsOwner;
    const reason = low ? `A ${r.stars}-star review: replies to these always come to you.` : ai.needsOwner ? (ai.why?.trim() || "Worth a look before it's posted.") : null;
    const d = await one<{ id: string }>(db,
      `insert into drafts (tenant_id, conversation_id, kind, category, reply_route, body, original_body, needs_attention, attention_reason)
       values (app_current_tenant(), $1, 'review', $2, 'google_review', $3, $3, $4, $5) returning id`,
      [conv!.id, forYou ? null : "review_reply", ai.reply.trim(), forYou, reason]);
    await db.query("insert into google_reviews (tenant_id, connection_id, review_name, stars, conversation_id, draft_id) values (app_current_tenant(), $1, $2, $3, $4, $5)",
      [conn.id, r.name, r.stars, conv!.id, d!.id]);
    await audit(db, { tenantId: tenant.id, actor: "system", action: "review.drafted", entity: "draft", entityId: d!.id, detail: { stars: r.stars, forYou } });
    out.next.push(await approveOrAsk(db, tenant, d!.id));
    out.made++; if (forYou) out.forYou++;
  }
  return out;
}

/** Posts an approved reply on Google. Called by the outbox. */
export async function postReviewReply(db: Db, conversationId: string, body: string): Promise<string> {
  const g = await one<{ review_name: string; connection_id: string }>(db, "select review_name, connection_id from google_reviews where conversation_id = $1", [conversationId]);
  if (!g) throw new Error("couldn't find the Google review this reply is for");
  const conn = await one<Connection>(db, "select * from channel_connections where id = $1 and status = 'active'", [g.connection_id]);
  if (!conn) throw new Error("your Google Business Profile isn't connected");
  await clients.googleBusiness.reply(await googleBusinessToken(db, conn), g.review_name, body);
  return g.review_name;
}
