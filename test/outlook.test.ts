// Outlook (Microsoft 365): sign in once, enquiries read from the inbox, replies sent in the same thread,
// times held in the Outlook calendar. Microsoft is faked; Postgres is real (TEST_DATABASE_URL is wiped).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";
process.env.WA_APP_SECRET = "test-app-secret";
process.env.WA_VERIFY_TOKEN = "verify-me";
process.env.GOOGLE_CLIENT_ID = "gid";
process.env.GOOGLE_CLIENT_SECRET = "gsecret";
process.env.MICROSOFT_CLIENT_ID = "mid";
process.env.MICROSOFT_CLIENT_SECRET = "msecret";
process.env.PUBLIC_BASE_URL = "https://platform.example";

const { getPool, closePool, withTenant, one, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { syncAgents } = await import("../src/cli/agents-sync.js");
const { clients } = await import("../src/integrations/index.js");
const { createTenant, setTenantStatus, addWebhook } = await import("../src/onboarding.js");
const { app } = await import("../src/app.js");
const { taskList } = await import("../src/jobs/tasks.js");
const { releaseQueue } = await import("../src/jobs/queue.js");
const { formatLocal } = await import("../src/time.js");
const { approveDraft } = await import("../src/decisions.js");
const { microsoftConnectLink } = await import("../src/google-link.js");
const { runOnce, Logger } = await import("graphile-worker");
const { fakeGoogle, fakeWhatsApp, fakeMicrosoft } = await import("./fakes.js");

const ms = fakeMicrosoft();
clients.google = fakeGoogle().client;
clients.whatsapp = fakeWhatsApp().client;
clients.microsoft = ms.client;

const jobErrors: string[] = [];
const logger = new Logger(() => (level, message) => { if (level === "error") jobErrors.push(message); });
async function drain() {
  for (let i = 0; i < 6; i++) await runOnce({ pgPool: getPool(), taskList, logger });
  assert.deepEqual(jobErrors, [], "jobs should not fail");
}
const poll = async () => { await taskList.poll_outlook!({}, {} as any); await drain(); };
const owner = { memberId: null, audit: "member:owner" };
const waiting = () => withTenant(P, (db) => one<any>(db, "select * from drafts where status = 'pending_approval' order by created_at desc limit 1"));
const weekdayOf = (d: Date) => formatLocal(d.toLocaleString("sv-SE", { timeZone: "Europe/London" }).replace(" ", "T").slice(0, 16)).split(" ")[0];

let P: string;

before(async () => {
  const pool = getPool();
  await pool.query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  await syncAgents(() => {});
  P = (await createTenant({ slug: "jo-nutrition", name: "Jo Nutrition", pack: "practitioner", owner: { name: "Jo", whatsapp: "07700 900021" }, settings: { signOff: "Jo" } })).id;
  await setTenantStatus(P, "active");
});

after(async () => { await releaseQueue(); await closePool(); });

test("the owner signs in with Microsoft once: Outlook mail and calendar, tokens encrypted, reading from now", async () => {
  const start = await app.request(microsoftConnectLink(P).replace("https://platform.example", ""));
  assert.equal(start.status, 302);
  const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
  ms.addEmail({ from: "old@example.com", body: "An old email from before connecting" });
  assert.equal((await app.request(`/oauth/microsoft/callback?code=abc&state=${encodeURIComponent(state)}`)).status, 200);
  assert.equal((await app.request(`/oauth/microsoft/callback?code=abc&state=${encodeURIComponent(state.slice(0, -2) + "xx")}`)).status, 400);
  const conns = await withTenant(P, (db) => many(db, "select kind, external_id, secret_ciphertext, cursor from channel_connections order by kind"));
  assert.deepEqual(conns.map((c) => c.kind), ["outlook", "outlook_calendar"]);
  assert.ok(conns.every((c) => c.external_id === "owner@outlook-biz.example" && !String(c.secret_ciphertext).includes("ms-refresh")));
  await poll();
  assert.equal((await withTenant(P, (db) => many(db, "select 1 from messages"))).length, 0, "the inbox from before isn't imported");
});

test("an Outlook enquiry -> times held in the Outlook calendar -> approved -> sent as a reply in the same thread", async () => {
  const id = ms.addEmail({ from: "Kit.Brown@example.com", name: "Kit Brown", subject: "Consultation", body: "Hi, could I book an initial consultation? Thanks, Kit" });
  ms.addEmail({ from: "owner@outlook-biz.example", body: "Our own sent mail is skipped" });
  await poll();
  const msg = await withTenant(P, (db) => one(db, "select channel, from_name, subject, channel_message_id from messages where direction = 'in'"));
  assert.deepEqual(msg, { channel: "email", from_name: "Kit Brown", subject: "Consultation", channel_message_id: `outlook:${id}` });
  assert.equal(ms.liveEvents().filter(([, e]) => e.status === "tentative").length, 3, "three times pencilled into Outlook");

  await approveDraft(P, owner, (await waiting()).id);
  await drain();
  assert.equal(ms.replies.length, 1);
  assert.equal(ms.replies[0].messageId, id, "a reply to Kit's own email");
  await poll();
  assert.equal((await withTenant(P, (db) => many(db, "select 1 from messages where direction = 'in'"))).length, 1, "polling again doesn't add it twice");
});

test("Kit picks a time by email -> confirmed in Outlook, the other times removed", async () => {
  const holds = await withTenant(P, (db) => many(db, "select id, start_at, calendar_event_id from holds where status = 'held' order by start_at"));
  const pick = holds[2];
  const reply = ms.addEmail({ from: "kit.brown@example.com", name: "Kit Brown", subject: "RE: Consultation", conversationId: "conv-AAMk-1",
    body: `${weekdayOf(new Date(pick.start_at))} is great.\n\nOn Mon, Jo wrote:\n> earlier text` });
  await poll();
  const live = ms.liveEvents();
  assert.equal(live.length, 1);
  assert.equal(live[0][0], pick.calendar_event_id);
  assert.equal(live[0][1].status, "confirmed");
  await approveDraft(P, owner, (await waiting()).id);
  await drain();
  assert.equal(ms.replies.at(-1)!.messageId, reply, "answers the latest email in the thread");
});

test("a website form enquiry is answered as a fresh Outlook email; an expired delta link restarts from now", async () => {
  const url = await addWebhook(P, "web_form");
  await app.request(url.replace("https://platform.example", ""), { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ submissionId: "f1", fields: { Name: "Sam Lee", Email: "sam@example.com", Message: "Do you do online sessions?" } }) });
  await drain();
  await approveDraft(P, owner, (await waiting()).id);
  await drain();
  assert.equal(ms.sent.length, 1);
  assert.equal(ms.sent[0].to, "sam@example.com");

  ms.state.expireDelta = true;
  await poll();
  const c = await withTenant(P, (db) => one(db, "select last_error, cursor from channel_connections where kind = 'outlook'"));
  assert.equal(c.last_error, null);
  assert.match(c.cursor.deltaLink, /^delta-/);
});
