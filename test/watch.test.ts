// Watch mode: WorkBot reads real enquiries and shows what it would have done, and why, but drafts nothing
// for sending, holds no times and sends nothing. Needs a throwaway Postgres in TEST_DATABASE_URL: it is wiped.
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

const { getPool, closePool, withTenant, one } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { syncAgents } = await import("../src/cli/agents-sync.js");
const { clients } = await import("../src/integrations/index.js");
const { createTenant, connectWhatsApp, setTenantStatus } = await import("../src/onboarding.js");
const { app } = await import("../src/app.js");
const { taskList } = await import("../src/jobs/tasks.js");
const { releaseQueue } = await import("../src/jobs/queue.js");
const { tryEnquiry } = await import("../src/workflows/try-enquiry.js");
const { runOnce, Logger } = await import("graphile-worker");
const { fakeGoogle, fakeWhatsApp, waWebhook } = await import("./fakes.js");

const google = fakeGoogle();
const wa = fakeWhatsApp();
clients.google = google.client;
clients.whatsapp = wa.client;

const jobErrors: string[] = [];
const logger = new Logger(() => (level, message) => { if (level === "error") jobErrors.push(message); });
async function drain() {
  for (let i = 0; i < 6; i++) await runOnce({ pgPool: getPool(), taskList, logger });
  assert.deepEqual(jobErrors, [], "jobs should not fail");
}
async function postWhatsApp(body: unknown) {
  const raw = JSON.stringify(body);
  const sig = "sha256=" + createHmac("sha256", process.env.WA_APP_SECRET!).update(raw).digest("hex");
  return app.request("/webhooks/whatsapp", { method: "POST", body: raw, headers: { "content-type": "application/json", "x-hub-signature-256": sig } });
}
const count = (t: string, table: string, where = "true") => withTenant(t, (db) => one<{ n: number }>(db, `select count(*)::int as n from ${table} where ${where}`)).then((r) => r!.n);

let A: string, B: string;
before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  await syncAgents(() => {});
  A = (await createTenant({ slug: "watch-a", name: "Watch A", pack: "flooring", owner: { name: "Mark", whatsapp: "07700 900001" }, settings: { signOff: "Mark" } })).id;
  B = (await createTenant({ slug: "watch-b", name: "Watch B", pack: "trades", owner: { name: "Olu", whatsapp: "07700 900002" } })).id;
  await connectWhatsApp(A, "WATCH_WA", "tenant-wa-token");
  await setTenantStatus(A, "watching");
  await setTenantStatus(B, "active");
});
after(async () => { await releaseQueue(); await closePool(); });

test("watch mode: a real enquiry gets a dry run with the working, and nothing is drafted, held or sent", async () => {
  const sentBefore = wa.sent.length;
  await postWhatsApp(waWebhook("WATCH_WA", "+447700900777", { type: "text", text: { body: "Hi, could you quote for laminate in our lounge? BS7" } }, "Pat Jones"));
  await drain();

  assert.equal(await count(A, "drafts"), 0, "no draft to approve or send");
  assert.equal(await count(A, "holds"), 0, "no calendar holds");
  assert.equal(await count(A, "outbox"), 0, "nothing queued to send");
  assert.equal(wa.sent.length, sentBefore, "nothing sent on WhatsApp");
  assert.equal(await count(A, "runs", "outcome = 'skipped' and outcome_reason = 'Watch mode'"), 1);

  const o = await withTenant(A, (db) => one<any>(db, "select * from observations"));
  assert.ok(o, "an observation was kept");
  assert.ok(o.reply && o.reply.length > 10, "it shows the reply it would have written");
  const triage = o.steps.find((s: any) => s.key === "triage");
  assert.ok(triage.working.some((w: any) => w.label === "Why"), "the working says why");
  assert.ok(o.steps.some((s: any) => s.key === "approve"));
  assert.ok(!JSON.stringify(o.steps).includes("+447700900777"), "no phone number in the working");
  assert.equal(await count(A, "audit_log", "action = 'run.observed'"), 1);
});

test("watch mode: another business can't see the observations (row-level security)", async () => {
  assert.equal(await count(B, "observations"), 0);
  assert.ok((await count(A, "observations")) > 0);
});

test("try it shows the working for each step", async () => {
  const r = await tryEnquiry(A, "Could you come and look at a squeaky floor next week?");
  for (const s of r.steps.filter((x) => x.key === "triage" || x.key === "reply")) assert.ok(s.working?.length, `${s.key} has working`);
});

test("switching on from watch mode answers the next enquiry as normal", async () => {
  await setTenantStatus(A, "active");
  await postWhatsApp(waWebhook("WATCH_WA", "+447700900778", { type: "text", text: { body: "Hello, do you fit vinyl flooring in kitchens?" } }, "Kim Lee"));
  await drain();
  assert.equal(await count(A, "drafts"), 1, "a draft to approve");
  assert.equal(await count(A, "observations"), 1, "no new observation once switched on");
});
