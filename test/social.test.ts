// Facebook Messenger and Instagram DMs: connect a Page, messages arrive by Meta's webhook, replies go back
// through the Page within 24 hours. Meta is faked; Postgres is real (TEST_DATABASE_URL is wiped).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";
process.env.WA_APP_SECRET = "test-app-secret";
process.env.WA_VERIFY_TOKEN = "verify-me";
process.env.GOOGLE_CLIENT_ID = "gid";
process.env.GOOGLE_CLIENT_SECRET = "gsecret";
process.env.PUBLIC_BASE_URL = "https://platform.example";

const { getPool, closePool, withTenant, one, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { syncAgents } = await import("../src/cli/agents-sync.js");
const { clients } = await import("../src/integrations/index.js");
const { createTenant, setTenantStatus } = await import("../src/onboarding.js");
const { app } = await import("../src/app.js");
const { taskList } = await import("../src/jobs/tasks.js");
const { releaseQueue } = await import("../src/jobs/queue.js");
const { approveDraft } = await import("../src/decisions.js");
const { replyPlan } = await import("../src/owner-reply.js");
const { connectFacebookPage } = await import("../src/social-dms.js");
const { runOnce, Logger } = await import("graphile-worker");
const { fakeGoogle, fakeWhatsApp, fakeMetaDm, dmWebhook } = await import("./fakes.js");

const meta = fakeMetaDm();
clients.google = fakeGoogle().client;
clients.whatsapp = fakeWhatsApp().client;
clients.metaDm = meta.client;

const jobErrors: string[] = [];
const logger = new Logger(() => (level, message) => { if (level === "error") jobErrors.push(message); });
async function drain() {
  for (let i = 0; i < 6; i++) await runOnce({ pgPool: getPool(), taskList, logger });
  assert.deepEqual(jobErrors, [], "jobs should not fail");
}
async function postMeta(body: unknown, secret = process.env.WA_APP_SECRET!) {
  const raw = JSON.stringify(body);
  const sig = "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
  return app.request("/webhooks/meta", { method: "POST", body: raw, headers: { "content-type": "application/json", "x-hub-signature-256": sig } });
}
const owner = { memberId: null, audit: "member:owner" };
const waiting = (t: string) => withTenant(t, (db) => one<any>(db, "select * from drafts where status = 'pending_approval' order by created_at desc limit 1"));

let A: string;
let B: string;
const PAGE = "2220000000";

before(async () => {
  const pool = getPool();
  await pool.query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  await syncAgents(() => {});
  A = (await createTenant({ slug: "jo-studio", name: "Jo's Studio", pack: "trades", owner: { name: "Jo", whatsapp: "07700 900031" } })).id;
  B = (await createTenant({ slug: "other", name: "Other", pack: "trades", owner: { name: "Olu", whatsapp: "07700 900032" } })).id;
  await setTenantStatus(A, "active");
  await setTenantStatus(B, "active");
});

after(async () => { await releaseQueue(); await closePool(); });

test("Meta's webhook check, and the Page is connected with its Instagram after the token is checked", async () => {
  assert.equal(await (await app.request("/webhooks/meta?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42")).text(), "42");
  assert.equal((await app.request("/webhooks/meta?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=42")).status, 403);

  await assert.rejects(connectFacebookPage(A, PAGE, "bad-page-token", true, "member:owner"), /doesn't know that Page ID/);
  await assert.rejects(connectFacebookPage(A, "1110000000", "page-token", true, "member:owner"), /no Instagram professional account/);
  const r = await connectFacebookPage(A, PAGE, "secret-page-token", true, "member:owner");
  assert.deepEqual({ page: r.page, instagram: r.instagram }, { page: "Jo's Studio", instagram: "@jostudio" });
  assert.deepEqual(meta.subscribed, [PAGE]);
  const conns = await withTenant(A, (db) => many(db, "select kind, external_id, secret_ciphertext, config from channel_connections order by kind"));
  assert.deepEqual(conns.map((c) => [c.kind, c.external_id]), [["facebook_page", PAGE], ["instagram", `ig-${PAGE}`]]);
  assert.ok(conns.every((c) => !String(c.secret_ciphertext).includes("secret-page-token")), "the token is encrypted");
});

test("a Messenger message -> draft in a short style -> approved -> sent back through the Page", async () => {
  assert.equal((await postMeta(dmWebhook("page", PAGE, "PSID-1", "Hi, do you fit kitchens?", "mid.1"), "wrong-secret")).status, 401);
  assert.equal((await postMeta(dmWebhook("page", PAGE, "PSID-1", "Hi, do you fit kitchens?", "mid.1"))).status, 200);
  await postMeta(dmWebhook("page", PAGE, "PSID-1", "Hi, do you fit kitchens?", "mid.1"));   // Meta resends: kept once
  await postMeta(dmWebhook("page", PAGE, "PSID-1", "Our own reply", "mid.echo", true));     // our own echo: ignored
  await postMeta(dmWebhook("page", "9990000000", "PSID-9", "For a Page nobody connected", "mid.x"));
  await drain();
  const msgs = await withTenant(A, (db) => many(db, "select channel, from_name, body from messages where direction = 'in'"));
  assert.deepEqual(msgs, [{ channel: "facebook", from_name: "Kit Brown", body: "Hi, do you fit kitchens?" }]);
  assert.equal((await withTenant(A, (db) => many(db, "select kind, value from contact_identities"))).length, 1);

  const d = await waiting(A);
  assert.equal(d.reply_route, "facebook");
  assert.equal(meta.sent.length, 0, "nothing goes until approved");
  await approveDraft(A, owner, d.id);
  await drain();
  assert.equal(meta.sent.length, 1);
  assert.deepEqual({ ...meta.sent[0], text: undefined }, { pageId: PAGE, kind: "facebook", to: "PSID-1", text: undefined });
  assert.equal((await withTenant(A, (db) => one(db, "select status from drafts where id = $1", [d.id]))).status, "sent");
});

test("an Instagram message is answered on Instagram, through the linked Page", async () => {
  await postMeta(dmWebhook("instagram", `ig-${PAGE}`, "IGSID-7", "Great work! Price for a bathroom?", "ig.mid.1"));
  await drain();
  const m = await withTenant(A, (db) => one(db, "select channel, from_name from messages where channel_message_id = 'ig.mid.1'"));
  assert.deepEqual(m, { channel: "instagram", from_name: "kit.makes" });
  const d = await waiting(A);
  assert.equal(d.reply_route, "instagram");
  await approveDraft(A, owner, d.id);
  await drain();
  assert.deepEqual({ ...meta.sent.at(-1)!, text: undefined }, { pageId: PAGE, kind: "instagram", to: "IGSID-7", text: undefined });
});

test("after 24 hours Meta won't take a reply: the owner is told to answer in the app; another business sees none of it", async () => {
  const conv = (await withTenant(A, (db) => one<{ id: string }>(db, "select conversation_id as id from messages where channel = 'instagram'")))!.id;
  await withTenant(A, (db) => db.query("update conversations set dm_window_closes_at = now() - interval '1 minute' where id = $1", [conv]));
  const plan = (await replyPlan(A, conv))!;
  assert.equal(plan.canSend, false);
  assert.match(plan.reason!, /Instagram only allows replies within 24 hours/);
  assert.deepEqual(await withTenant(B, (db) => many(db, "select * from contact_identities")), []);
  assert.deepEqual(await withTenant(B, (db) => many(db, "select * from channel_connections")), []);
});
