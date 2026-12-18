// Website sign-ups: the human check (Cloudflare Turnstile), then the welcome series from hello@heyworkbot.com.
// Email sending and the human check are replaced by fakes. Wipes TEST_DATABASE_URL.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Hono } from "hono";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";
process.env.WA_APP_SECRET = "x"; process.env.WA_VERIFY_TOKEN = "x"; process.env.GOOGLE_CLIENT_ID = "x"; process.env.GOOGLE_CLIENT_SECRET = "x";
process.env.RESEND_API_KEY = "re_test";
process.env.TURNSTILE_SECRET_KEY = "ts_test";
process.env.TURNSTILE_SITE_KEY = "0x4AAAAAAAtestsitekey";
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
const { webSite } = await import("../src/web.js");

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
const checked: { token: string; ip?: string }[] = [];
clients.humanCheck = { verify: async (token, ip) => { checked.push({ token, ip }); return token === "human-ok"; } };
const join = (email: string, extra: Record<string, unknown> = {}) => post("/waitlist", { email, human: "human-ok", ...extra });
const lastTo = (to: string) => [...outbox].reverse().find((m) => m.to === to);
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

test("human check: no token or a failed one is refused and saves nothing; a passed one signs up, no code needed", async () => {
  const none = await post("/waitlist", { email: "bot1@example.co.uk" });
  assert.equal(none.status, 400);
  assert.deepEqual(await none.json(), { ok: false, reason: "human" });
  assert.equal((await post("/waitlist", { email: "bot2@example.co.uk", human: "forged" })).status, 400);
  assert.equal(await row("bot1@example.co.uk"), undefined);
  assert.equal(await row("bot2@example.co.uk"), undefined);

  const r = await join(" Kim@Example.co.uk ");
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  assert.ok(checked.some((c) => c.token === "human-ok" && c.ip), "checked with Cloudflare, with the visitor's address");
  assert.ok(await row("kim@example.co.uk"));
  assert.equal((await join("not an email")).status, 400);

  // The site key is public and comes from the server; the page allows Cloudflare's widget.
  const site = new Hono();
  site.route("/", webSite("/nonexistent"));
  assert.deepEqual(await (await site.request("/human-check.json")).json(), { siteKey: "0x4AAAAAAAtestsitekey" });
});

test("welcome series: three emails, spaced out, with a working unsubscribe link; stops once they're on a business", async () => {
  await join("jo@example.co.uk");
  let r = await sendDueWelcomes();
  assert.ok(r.sent >= 1);
  const first = lastTo("jo@example.co.uk")!;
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
  assert.equal(lastTo("jo@example.co.uk")!.subject, "Shall we get you set up?");

  // A repeat sign-up doesn't restart the series.
  await join("jo@example.co.uk");
  assert.equal((await row("jo@example.co.uk")).welcome_step, 2);

  // Set up on a business: the series stops.
  await createTenant({ slug: "jos-floors", name: "Jo's", pack: "trades", owner: { name: "Jo", email: "jo@example.co.uk" } });
  await due("jo@example.co.uk");
  r = await sendDueWelcomes();
  assert.equal(r.stopped, 1);
  assert.equal((await row("jo@example.co.uk")).welcome_next_at, null);

  // The last one, then nothing more.
  await join("sam@example.co.uk");
  for (let i = 0; i < 3; i++) { await due("sam@example.co.uk"); await sendDueWelcomes(); }
  assert.equal(lastTo("sam@example.co.uk")!.subject, "What WorkBot does for you");
  assert.equal((await row("sam@example.co.uk")).welcome_next_at, null);
  assert.equal(outbox.filter((m) => m.to === "sam@example.co.uk").length, 3);

  // Someone else unsubscribes from the link (opening it only shows a button).
  await join("ray@example.co.uk");
  await sendDueWelcomes();
  const link = new URL(lastTo("ray@example.co.uk")!.headers!["List-Unsubscribe"].slice(1, -1));
  assert.equal((await app.request(`${link.pathname}${link.search}`)).status, 200);
  assert.equal((await row("ray@example.co.uk")).unsubscribed_at, null, "just opening the link changes nothing");
  const done = await app.request(`${link.pathname}${link.search}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
  assert.equal(done.status, 200);
  const ray = await row("ray@example.co.uk");
  assert.ok(ray.unsubscribed_at); assert.equal(ray.welcome_next_at, null);
  assert.equal((await app.request("/waitlist/unsubscribe?t=abc.def", { method: "POST" })).status, 400);
  assert.match(first.text, /You're receiving this because you signed up to the HeyWorkBot free trial/);

  // The page's second choice: off the free-trial list altogether (the sign-up is deleted).
  await join("eve@example.co.uk");
  await sendDueWelcomes();
  const eve = new URL(lastTo("eve@example.co.uk")!.headers!["List-Unsubscribe"].slice(1, -1));
  const page = await (await app.request(`${eve.pathname}${eve.search}`)).text();
  assert.match(page, /Unsubscribe from emails/); assert.match(page, /take me off the free-trial list/);
  const t = eve.searchParams.get("t")!;
  const gone = await app.request("/waitlist/unsubscribe", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ t, what: "list" }).toString() });
  assert.equal(gone.status, 200);
  assert.match(await gone.text(), /off the free-trial list/);
  assert.equal(await row("eve@example.co.uk"), undefined, "sign-up deleted");

  const audits = await withAdmin((db) => many<any>(db, "select action, detail from audit_log where entity = 'waitlist'"));
  assert.ok(audits.some((a) => a.action === "waitlist.welcome_sent"));
  assert.ok(!JSON.stringify(audits).includes("@"), "no email addresses in the audit trail");
});

test("a failed send is tried again later; earlier sign-ups and the cheat sheet get no welcome emails", async () => {
  await join("lee@example.co.uk");
  failNext = true;
  const r = await sendDueWelcomes();
  assert.equal(r.failed, 1);
  assert.equal((await row("lee@example.co.uk")).welcome_step, 0);
  await due("lee@example.co.uk");
  await sendDueWelcomes();
  assert.equal((await row("lee@example.co.uk")).welcome_step, 1, "sent on the next try");

  await withAdmin((db) => db.query("insert into waitlist (email) values ('old@example.co.uk')"));
  await join("sheet@example.co.uk", { from: "cheat_sheet" });
  await sendDueWelcomes();
  assert.ok(!outbox.some((m) => m.to === "old@example.co.uk" || m.to === "sheet@example.co.uk"));
});

test("referrals still count on sign-up", async () => {
  const code = (await withAdmin((db) => one<{ referral_code: string }>(db, "select referral_code from tenants where id = $1", [A])))!.referral_code;
  await join("pat@example.co.uk", { ref: code });
  assert.equal((await referralSummary(A)).signed_up, 1);
});

test("quiet-fortnight line: in the first welcome email until 4 January, then gone", async () => {
  const { welcomeEmail } = await import("../src/signup-emails.js");
  const during = welcomeEmail(1, "a@b.example", "https://heyworkbot.example/u", new Date("2026-12-20T09:00:00Z"));
  assert.match(during.text, /21 December to 4 January/);
  assert.doesNotMatch(during.text + during.html, /£/, "no prices");
  const lastDay = welcomeEmail(1, "a@b.example", "https://heyworkbot.example/u", new Date("2027-01-04T23:00:00Z"));
  assert.match(lastDay.text, /21 December to 4 January/);
  const after = welcomeEmail(1, "a@b.example", "https://heyworkbot.example/u", new Date("2027-01-05T00:00:00Z"));
  assert.doesNotMatch(after.text, /21 December/, "the offer ends");
  assert.match(after.text, /2 weeks free/, "the rest is unchanged");
});
