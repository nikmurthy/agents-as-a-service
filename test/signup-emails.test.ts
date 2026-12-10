// Website sign-ups with email checks: a 6-digit code, then the welcome series from hello@heyworkbot.com.
// Email sending is replaced by a recording fake. Wipes TEST_DATABASE_URL.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";
process.env.WA_APP_SECRET = "x"; process.env.WA_VERIFY_TOKEN = "x"; process.env.GOOGLE_CLIENT_ID = "x"; process.env.GOOGLE_CLIENT_SECRET = "x";
process.env.RESEND_API_KEY = "re_test";
process.env.SITE_URL = "https://heyworkbot.example";

const { getPool, closePool, withAdmin, one, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { syncAgents } = await import("../src/cli/agents-sync.js");
const { createTenant } = await import("../src/onboarding.js");
const { releaseQueue } = await import("../src/jobs/queue.js");
const { clients } = await import("../src/integrations/index.js");
const { app } = await import("../src/app.js");
const { sendDueWelcomes } = await import("../src/web.js");
const { referralSummary } = await import("../src/referrals.js");

type Sent = { to: string; subject: string; text: string; html: string; headers?: Record<string, string> };
const outbox: Sent[] = [];
let failNext = false;
clients.email = {
  send: async (m) => { if (failNext) { failNext = false; throw new Error("Resend 429: daily quota"); } outbox.push(m); return { id: `em-${outbox.length}` }; },
  check: async () => ({ ok: true, detail: "fake" }),
};

let ip = 0;
const post = (path: string, body: unknown) => app.request(path, {
  method: "POST", headers: { "Content-Type": "application/json", "fly-client-ip": `203.0.113.${++ip % 250}` }, body: JSON.stringify(body) });
const codeFor = (to: string) => [...outbox].reverse().find((m) => m.to === to && /is your HeyWorkBot code/.test(m.subject))!.subject.slice(0, 6);
const row = (email: string) => withAdmin((db) => one<any>(db, "select * from waitlist where email = $1", [email]));
const due = (email: string) => withAdmin((db) => db.query("update waitlist set welcome_next_at = now() - interval '1 minute' where email = $1", [email]));

let A: string;
before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  await syncAgents(() => {});
  A = (await createTenant({ slug: "ref-a", name: "Ref A", pack: "trades", owner: { name: "Ana", email: "ana@a.example", whatsapp: "07700 900021" } })).id;
});
after(async () => { await releaseQueue(); await closePool(); });

test("sign-up: a code is emailed, the same answer for a repeat, and only a hash of the code is kept", async () => {
  const r = await post("/waitlist", { email: " Kim@Example.co.uk " });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, check: true });
  const code = codeFor("kim@example.co.uk");
  assert.match(code, /^\d{6}$/);
  const w = await row("kim@example.co.uk");
  assert.equal(w.verify_required, true); assert.equal(w.verified_at, null);
  assert.ok(w.code_hash && !w.code_hash.includes(code), "the code itself isn't stored");

  const before = outbox.length;
  const again = await post("/waitlist", { email: "kim@example.co.uk" });
  assert.deepEqual(await again.json(), { ok: true, check: true }, "same answer");
  assert.equal(outbox.length, before, "no second code within 30 seconds");

  const audits = await withAdmin((db) => many<any>(db, "select action, detail from audit_log where entity = 'waitlist'"));
  assert.ok(audits.some((a) => a.action === "waitlist.code_sent"));
  assert.ok(!JSON.stringify(audits).includes("@"), "no email addresses in the audit trail");
});

test("sign-up: wrong codes are refused, 5 wrong tries use the code up, the right one confirms and starts the welcome emails", async () => {
  await post("/waitlist", { email: "lee@example.co.uk" });
  const code = codeFor("lee@example.co.uk");
  const wrong = code === "000000" ? "111111" : "000000";
  assert.equal((await post("/waitlist/verify", { email: "lee@example.co.uk", code: wrong })).status, 400);
  assert.equal((await post("/waitlist/verify", { email: "nobody@example.co.uk", code })).status, 400, "not on the list: same answer");
  assert.equal((await post("/waitlist/verify", { email: "lee@example.co.uk", code: "12" })).status, 400);

  const ok = await post("/waitlist/verify", { email: "LEE@example.co.uk", code: `${code.slice(0, 3)} ${code.slice(3)}` });
  assert.equal(ok.status, 200);
  const w = await row("lee@example.co.uk");
  assert.ok(w.verified_at); assert.equal(w.code_hash, null); assert.ok(w.welcome_next_at);
  assert.equal((await post("/waitlist/verify", { email: "lee@example.co.uk", code })).status, 400, "a code works once");

  await post("/waitlist", { email: "max@example.co.uk" });
  const right = codeFor("max@example.co.uk");
  const bad = right === "999999" ? "888888" : "999999";
  for (let i = 0; i < 5; i++) await post("/waitlist/verify", { email: "max@example.co.uk", code: bad });
  assert.equal((await post("/waitlist/verify", { email: "max@example.co.uk", code: right })).status, 400, "used up after 5 wrong tries");
  assert.equal((await row("max@example.co.uk")).verified_at, null);
});

test("welcome series: three emails, spaced out, with a working unsubscribe link; stops once they're on a business", async () => {
  await post("/waitlist", { email: "jo@example.co.uk" });
  await post("/waitlist/verify", { email: "jo@example.co.uk", code: codeFor("jo@example.co.uk") });
  await due("jo@example.co.uk");
  let r = await sendDueWelcomes();
  assert.ok(r.sent >= 1);
  const first = [...outbox].reverse().find((m) => m.to === "jo@example.co.uk")!;
  assert.equal(first.subject, "Welcome to HeyWorkBot");
  assert.match(first.text, /2 weeks free/);
  assert.doesNotMatch(first.text + first.html, /£/, "no prices in emails");
  assert.match(first.headers!["List-Unsubscribe"], /^<https:\/\/heyworkbot\.example\/waitlist\/unsubscribe\?t=/);

  const w = await row("jo@example.co.uk");
  assert.equal(w.welcome_step, 1);
  assert.ok(new Date(w.welcome_next_at).getTime() > Date.now() + 86_400_000, "the next one is days away");
  const n = outbox.length;
  await sendDueWelcomes();
  assert.equal(outbox.length, n, "nothing more until it's due");

  await due("jo@example.co.uk");
  await sendDueWelcomes();
  assert.equal(outbox.at(-1)!.subject, "Shall we get you set up?");

  // Set up on a business: the series stops.
  await createTenant({ slug: "jos-floors", name: "Jo's", pack: "trades", owner: { name: "Jo", email: "jo@example.co.uk" } });
  await due("jo@example.co.uk");
  r = await sendDueWelcomes();
  assert.equal(r.stopped, 1);
  assert.equal((await row("jo@example.co.uk")).welcome_next_at, null);
  assert.equal((await row("jo@example.co.uk")).welcome_step, 2);

  // Someone else unsubscribes from the link (opening it only shows a button).
  await post("/waitlist", { email: "ray@example.co.uk" });
  await post("/waitlist/verify", { email: "ray@example.co.uk", code: codeFor("ray@example.co.uk") });
  await due("ray@example.co.uk");
  await sendDueWelcomes();
  const link = new URL(outbox.at(-1)!.headers!["List-Unsubscribe"].slice(1, -1));
  const page = await app.request(`${link.pathname}${link.search}`);
  assert.equal(page.status, 200);
  assert.equal((await row("ray@example.co.uk")).unsubscribed_at, null, "just opening the link changes nothing");
  const done = await app.request(`${link.pathname}${link.search}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
  assert.equal(done.status, 200);
  const ray = await row("ray@example.co.uk");
  assert.ok(ray.unsubscribed_at); assert.equal(ray.welcome_next_at, null);
  const forged = await app.request("/waitlist/unsubscribe?t=abc.def", { method: "POST" });
  assert.equal(forged.status, 400);
});

test("a failed send says so and lets them try again; earlier sign-ups and the cheat sheet get no code or emails", async () => {
  failNext = true;
  const r = await post("/waitlist", { email: "ana2@example.co.uk" });
  assert.equal(r.status, 503);
  assert.equal((await post("/waitlist", { email: "ana2@example.co.uk" })).status, 200, "can ask again straight away");
  assert.ok(codeFor("ana2@example.co.uk"));

  await withAdmin((db) => db.query("insert into waitlist (email, verify_required) values ('old@example.co.uk', false)"));
  await withAdmin((db) => db.query("update waitlist set welcome_next_at = null where email = 'old@example.co.uk'"));
  const n = outbox.length;
  await sendDueWelcomes();
  assert.ok(!outbox.slice(n).some((m) => m.to === "old@example.co.uk"), "earlier sign-ups are left alone");

  const sheet = await post("/waitlist", { email: "sheet@example.co.uk", from: "cheat_sheet" });
  assert.deepEqual(await sheet.json(), { ok: true });
  assert.ok(!outbox.some((m) => m.to === "sheet@example.co.uk"));
  assert.equal((await row("sheet@example.co.uk")).verify_required, false);
});

test("a referral only counts once the email is confirmed", async () => {
  const code = (await withAdmin((db) => one<{ referral_code: string }>(db, "select referral_code from tenants where id = $1", [A])))!.referral_code;
  await post("/waitlist", { email: "pat@example.co.uk", ref: code });
  assert.equal((await referralSummary(A)).signed_up, 0, "not yet");
  await post("/waitlist/verify", { email: "pat@example.co.uk", code: codeFor("pat@example.co.uk") });
  assert.equal((await referralSummary(A)).signed_up, 1);
});
