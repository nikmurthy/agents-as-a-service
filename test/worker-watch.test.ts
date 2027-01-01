// Worker heartbeat and stall alert (Dec 2026 incident: worker stopped for weeks, nobody told). Wipes TEST_DATABASE_URL.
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
process.env.RESEND_API_KEY = "re_test";
process.env.ALERT_EMAILS = "charlotte@example.com, ops@example.com";

const { getPool, closePool } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { clients } = await import("../src/integrations/index.js");
const { enqueue, releaseQueue } = await import("../src/jobs/queue.js");
const { app } = await import("../src/app.js");
const { checkWorker, workerStatus, resetWorkerAlert } = await import("../src/worker-watch.js");

const sent: { to: string; subject: string }[] = [];
clients.email = { send: async (m) => { sent.push({ to: m.to, subject: m.subject }); return { id: "e" }; }, check: async () => ({ ok: true, detail: "" }) };

before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  await enqueue("welcome_emails", {});
});
after(async () => { await releaseQueue(); await closePool(); });

const age = (mins: number) => getPool().query("update graphile_worker._private_jobs set run_at = now() - make_interval(mins => $1)", [mins]);

test("a job due a minute ago is fine; nothing alerts", async () => {
  resetWorkerAlert(); sent.length = 0;
  await age(1);
  assert.equal((await workerStatus()).state, "ok");
  await checkWorker();
  assert.equal(sent.length, 0);
});

test("a job overdue by 10+ minutes alerts the admins once, shows on /health, and says when it recovers", async () => {
  await age(11);
  const s = await checkWorker();
  assert.equal(s.state, "stalled");
  assert.deepEqual(sent.map((m) => m.to), ["charlotte@example.com", "ops@example.com"]);
  assert.match(sent[0].subject, /stopped/);
  await checkWorker();
  assert.equal(sent.length, 2, "one alert per outage");
  const health = await (await app.request("/health")).json();
  assert.equal(health.ok, true);
  assert.equal(health.worker.state, "stalled");
  await age(0);
  await checkWorker();
  assert.equal(sent.length, 4);
  assert.match(sent[2].subject, /running again/);
});

test("a job that has used up its tries is not a stopped worker: the queue will never pick it up again", async () => {
  resetWorkerAlert(); sent.length = 0;
  await age(60);
  await getPool().query("update graphile_worker._private_jobs set attempts = max_attempts, last_error = 'gave up'");
  const s = await checkWorker();
  assert.equal(s.state, "ok");
  assert.equal(s.overdueJobs, 0);
  assert.equal(sent.length, 0);
});
