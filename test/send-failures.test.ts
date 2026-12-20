// A reply that can't be sent: the reason is explained, the broken connection is marked and the owner emailed once,
// "Try again" refuses until the connection works and then sends the same reply once, and the trail says what happened.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";
process.env.RESEND_API_KEY = "re_test_not_real";
process.env.PUBLIC_BASE_URL = "https://platform.example";

const { getPool, closePool, withTenant, one, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { clients } = await import("../src/integrations/index.js");
const { createTenant, connectWhatsApp, setTenantStatus } = await import("../src/onboarding.js");
const { sendOutbox } = await import("../src/outbox.js");
const { retryFailedDraft } = await import("../src/decisions.js");
const { taskList } = await import("../src/jobs/tasks.js");
const { runOnce, Logger } = await import("graphile-worker");
const { explainSendError, cleanReason } = await import("../src/send-errors.js");
const { feed } = await import("../src/admin/feed.js");
const { fakeWhatsApp } = await import("./fakes.js");

const wa = fakeWhatsApp();
let failWith: string | undefined;
clients.whatsapp = { ...wa.client, sendText: async (from, to, text) => { if (failWith) throw new Error(failWith); return wa.client.sendText(from, to, text); } };
const emails: { to: string; subject: string; text: string }[] = [];
clients.email = { send: async (m) => { emails.push({ to: m.to, subject: m.subject, text: m.text }); return { id: `e${emails.length}` }; }, check: async () => ({ ok: true, detail: "" }) };

const logger = new Logger(() => () => {});
const drain = async () => { for (let i = 0; i < 4; i++) await runOnce({ pgPool: getPool(), taskList, logger }); };
const actor = { memberId: null, audit: "admin:test@example.com" };

let A: string;
before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  A = (await createTenant({ slug: "failing-trader", name: "Failing Trader", pack: "trades", owner: { name: "Sam Owner", email: "sam@business.example" } })).id;
  await connectWhatsApp(A, "NUM_1", "old-token");
  await setTenantStatus(A, "active");
});
after(closePool);

let seq = 0;
async function approvedDraft(body: string) {
  const phone = `+4477009002${String(++seq).padStart(2, "0")}`;
  return withTenant(A, async (db) => {
    const ct = await one<{ id: string }>(db, "insert into contacts (tenant_id, name) values (app_current_tenant(), 'Jo Bloggs') returning id");
    await db.query("insert into contact_identities (tenant_id, contact_id, kind, value) values (app_current_tenant(), $1, 'phone', $2)", [ct!.id, phone]);
    const cv = await one<{ id: string }>(db, "insert into conversations (tenant_id, contact_id, last_inbound_at, whatsapp_window_closes_at) values (app_current_tenant(), $1, now(), now() + interval '20 hours') returning id", [ct!.id]);
    const d = await one<{ id: string }>(db, "insert into drafts (tenant_id, conversation_id, reply_route, body, original_body, status) values (app_current_tenant(), $1, 'whatsapp', $2, $2, 'approved') returning id", [cv!.id, body]);
    return { draftId: d!.id, conversationId: cv!.id };
  });
}

test("known errors are explained in plain English, with the right fix", () => {
  const token = explainSendError("WhatsApp API 401: Authentication Error", "whatsapp");
  assert.equal(token.kind, "token_expired");
  assert.equal(token.title, "WhatsApp connection expired");
  assert.equal(token.fix?.label, "Reconnect WhatsApp");
  assert.equal(token.breaksConnection, "whatsapp");

  const locked = explainSendError("Meta has locked or restricted your WhatsApp account", "whatsapp");
  assert.equal(locked.kind, "account_restricted");
  assert.equal(locked.fix?.label, "Check your Meta account");
  assert.equal(locked.fix?.to, "link");

  assert.equal(explainSendError("WhatsApp only allows replies within 24 hours of the customer's last message", "whatsapp").retryable, false);
  assert.equal(explainSendError("something odd").kind, "other");
  assert.equal(explainSendError(undefined).kind, "other");
});

test("error text is stripped of anything token-like before it is stored", () => {
  const out = cleanReason("Invalid token EAAGm0PX4ZCpsBAKxyzxyzxyzxyzxyzxyzxyzxyzxyz1234567890 for this app");
  assert.ok(!out.includes("EAAGm0PX4ZCpsBAK"));
  assert.ok(out.startsWith("Invalid token"));
});

test("a rejected token fails the reply once, breaks the connection, emails the owner once, and the trail says why", async () => {
  failWith = "WhatsApp API 401: Authentication Error";
  const first = await approvedDraft("Hi Jo, happy to quote.");
  await sendOutbox(A, first.draftId);   // no retries wasted on a token that can't work

  const d = await withTenant(A, (db) => one<any>(db, "select d.status, o.error, o.attempts from drafts d join outbox o on o.draft_id = d.id where d.id = $1", [first.draftId]));
  assert.equal(d.status, "failed");
  assert.match(d.error, /401/);
  assert.equal(d.attempts, 1, "tried once, not five times");

  const conn = await withTenant(A, (db) => one<any>(db, "select status, last_error from channel_connections where kind = 'whatsapp'"));
  assert.equal(conn.status, "error");
  assert.equal(conn.last_error, "WhatsApp connection expired");
  assert.equal(emails.length, 1);
  assert.equal(emails[0].to, "sam@business.example");
  assert.match(emails[0].subject, /WhatsApp has stopped working/);
  assert.ok(!emails[0].text.includes("Jo"), "no customer details in the alert");

  // A second failure on the same dead connection doesn't email again.
  const second = await approvedDraft("Hi again.");
  await sendOutbox(A, second.draftId);
  assert.equal(emails.length, 1, "told once");

  const audit = await withTenant(A, (db) => many<any>(db, "select action, detail from audit_log where action in ('reply.failed', 'connection.broken') order by id"));
  assert.equal(audit.find((a) => a.action === "reply.failed")!.detail.kind, "token_expired");
  assert.ok(audit.some((a) => a.action === "connection.broken"));

  const items = await withTenant(A, (db) => feed(db, "Europe/London", { conversationId: first.conversationId, limit: 50 }));
  const line = items.find((i) => /Couldn't send/.test(i.text));
  assert.ok(line, "the trail has a line for it");
  assert.match(line!.text, /WhatsApp connection expired/);
  assert.match(line!.why ?? "", /401/, "and the service's own error text");
});

test("Try again refuses while the connection is broken, then sends the same reply once when it works", async () => {
  const { draftId } = await withTenant(A, (db) => one<any>(db, "select id as \"draftId\" from drafts where status = 'failed' order by created_at limit 1"));
  const before = wa.sent.length;

  const refused = await retryFailedDraft(A, actor, draftId);
  assert.equal(refused.ok, false);
  assert.equal((refused as any).reason, "not_healthy");
  assert.equal(wa.sent.length, before, "nothing sent");

  await connectWhatsApp(A, "NUM_1", "new-permanent-token");   // reconnecting makes it active again
  failWith = undefined;
  const ok = await retryFailedDraft(A, actor, draftId);
  assert.equal(ok.ok, true);
  await drain();
  assert.equal(wa.sent.length, before + 1, "sent once");
  assert.equal(wa.sent.at(-1)!.text, "Hi Jo, happy to quote.");

  const row = await withTenant(A, (db) => one<any>(db, "select d.status, o.status as ostatus from drafts d join outbox o on o.draft_id = d.id where d.id = $1", [draftId]));
  assert.equal(row.status, "sent");
  assert.equal(row.ostatus, "sent");

  const again = await retryFailedDraft(A, actor, draftId);
  assert.equal(again.ok, false, "a sent reply can't be sent twice");
  assert.equal((again as any).reason, "not_failed");
});

test("'I've dealt with it' puts a failed reply away without sending, once, and it leaves the warning", async () => {
  failWith = "WhatsApp API 401: Authentication Error";
  const d = await approvedDraft("Hi, sorted another way.");
  await sendOutbox(A, d.draftId);
  const before = wa.sent.length;
  const { dismissFailedSend } = await import("../src/decisions.js");
  const r = await dismissFailedSend(A, actor, d.draftId);
  assert.equal(r.ok, true);
  assert.equal(wa.sent.length, before, "nothing sent");
  assert.equal((await withTenant(A, (db) => one<any>(db, "select status from drafts where id = $1", [d.draftId])))!.status, "superseded");
  const again = await dismissFailedSend(A, actor, d.draftId);
  assert.equal(again.ok, false);
  const acts = await withTenant(A, (db) => many<any>(db, "select action from audit_log where entity_id = $1 and action = 'reply.failed_dismissed'", [d.draftId]));
  assert.equal(acts.length, 1);
  failWith = undefined;
});
