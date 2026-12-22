// The private prospect page route (HWB-040). Needs a throwaway Postgres in TEST_DATABASE_URL: it is wiped.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";
process.env.WA_APP_SECRET = "x"; process.env.WA_VERIFY_TOKEN = "x"; process.env.GOOGLE_CLIENT_ID = "x"; process.env.GOOGLE_CLIENT_SECRET = "x";

const { getPool, closePool, withAdmin } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { releaseQueue } = await import("../src/jobs/queue.js");
const { createProspectPage } = await import("../src/prospect-pages.js");
const { app } = await import("../src/app.js");
const { resetProspectViewLimitForTests } = await import("../src/prospect-view-limit.js");

before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
});
after(async () => { await releaseQueue(); await closePool(); });

const samples = [
  { enquiry: "Can I book a cut on Friday?", reply: "Thanks, let me check. [your name]" },
  { enquiry: "Do you do trials?", reply: "Yes, tell me your date. [your name]" },
  { enquiry: "I want my money back <script>alert(1)</script>", reply: "Passed to you. WorkBot doesn't answer this one: it flags it for you to reply to yourself." },
];

test("a valid token shows the three samples and the approval line, never indexed, no referrer", async () => {
  resetProspectViewLimitForTests();
  const p = await createProspectPage("admin:t", { businessName: "Rose Hair Studio", trade: "hairdresser", facts: [{ value: "Open Tuesday to Saturday", source: "from your website" }], sampleEnquiries: samples });
  const r = await app.request(`/p/${p.token}`);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /Nothing is sent without your OK/);
  for (const s of samples) assert.ok(html.includes(s.enquiry.replace(/</g, "&lt;").replace(/>/g, "&gt;")));
  assert.ok(!html.includes("<script>alert"));
  assert.match(html, /from your website/);
  assert.match(r.headers.get("x-robots-tag")!, /noindex/);
  assert.equal(r.headers.get("referrer-policy"), "no-referrer");
  assert.match(html, /name="robots" content="noindex/);
  assert.ok(!/£\s?\d/.test(html), "no prices");
});

test("unknown, expired and claimed links all show the same ended page", async () => {
  resetProspectViewLimitForTests();
  const a = await createProspectPage("admin:t", { businessName: "Old Co", trade: "plumber", facts: [], sampleEnquiries: [] });
  await withAdmin((db) => db.query("update prospect_pages set expires_at = now() - interval '1 day' where id = $1", [a.id]));
  const b = await createProspectPage("admin:t", { businessName: "Claimed Co", trade: "plumber", facts: [], sampleEnquiries: [] });
  await withAdmin((db) => db.query("update prospect_pages set status = 'claimed' where id = $1", [b.id]));
  const bodies = await Promise.all([`/p/${a.token}`, `/p/${b.token}`, "/p/" + "x".repeat(30), "/p/short"].map(async (u) => { const r = await app.request(u); assert.equal(r.status, 200); return r.text(); }));
  assert.ok(bodies.every((t) => t === bodies[0] && /This link has ended/.test(t) && !/Old Co|Claimed Co/.test(t)));
});

test("too many views from one address are refused", async () => {
  resetProspectViewLimitForTests();
  let last = 200;
  for (let i = 0; i < 61; i++) last = (await app.request("/p/" + "y".repeat(30), { headers: { "fly-client-ip": "9.9.9.9" } })).status;
  assert.equal(last, 429);
  resetProspectViewLimitForTests();
});

test("the sitemap and llms.txt do not mention /p/", async () => {
  const { readFileSync, existsSync } = await import("node:fs");
  const files = ["apps/web/app/sitemap.ts", "apps/web/public/llms.txt", "apps/web/app/robots.ts"].filter(existsSync);
  for (const f of files) assert.ok(!readFileSync(f, "utf8").includes("/p/"), f);
});

test("the approval promise and data card match /trust word for word, in order, and keep to the owner's rules", async () => {
  resetProspectViewLimitForTests();
  const { readFileSync } = await import("node:fs");
  const { PROMISE_HEADING, PROMISE_CARDS, WRONG_HEADING, WRONG_TEXT, DATA_HEADING, DATA_POINTS } = await import("../src/prospect-page-copy.js");
  const trust = readFileSync(new URL("../apps/web/app/trust/page.tsx", import.meta.url), "utf8").replace(/&apos;/g, "'");
  for (const x of [PROMISE_HEADING, WRONG_HEADING, DATA_HEADING, WRONG_TEXT.replace(/\s+/g, " ")]) assert.ok(trust.replace(/\s+/g, " ").includes(x.slice(0, 60)), `trust page has: ${x.slice(0, 40)}`);
  for (const [t] of [...PROMISE_CARDS, ...DATA_POINTS]) assert.ok(trust.includes(t.replace(/\.$/, "")), `trust page has: ${t}`);
  for (const [, x] of PROMISE_CARDS) assert.ok(trust.includes(x), `trust page card text: ${x.slice(0, 30)}`);
  const p = await createProspectPage("admin:t", { businessName: "Copy Co", trade: "plumber", facts: [], sampleEnquiries: samples });
  const html = await (await app.request(`/p/${p.token}`)).text();
  assert.ok(html.indexOf(PROMISE_HEADING) > 0);
  assert.ok(html.indexOf(WRONG_HEADING) > html.indexOf(PROMISE_HEADING), "the promise comes first");
  assert.ok(html.indexOf(WRONG_HEADING) < html.indexOf("Three enquiries, three drafts"), "risk copy comes before the sample enquiries");
  for (const [t] of PROMISE_CARDS) assert.ok(html.includes(t));
  assert.ok(html.indexOf(DATA_HEADING) > html.indexOf("Three enquiries, three drafts"));
  for (const [t] of DATA_POINTS) assert.ok(html.includes(t));
  assert.ok(!/UK servers|London|Anthropic|Supabase|Fly\.io|£\s?\d/i.test(html));
});

test("the page carries the missed-enquiry calculator with empty boxes, and works the sum without any request", async () => {
  resetProspectViewLimitForTests();
  const p = await createProspectPage("admin:t", { businessName: "Calc Co", trade: "plumber", facts: [], sampleEnquiries: samples });
  const html = await (await app.request(`/p/${p.token}`)).text();
  assert.match(html, /What a missed enquiry costs you/);
  assert.match(html, /your own numbers, not ours/);
  for (const id of ["cm", "cv", "cw"]) assert.match(html, new RegExp(`id="${id}"[^>]*placeholder="e\\.g\\. \\d+"`));
  assert.ok(!/<input[^>]*\svalue=/.test(html), "boxes start empty");
  const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
  assert.ok(!/fetch|XMLHttpRequest|sendBeacon|WebSocket/.test(script), "makes no request");
  // run it against a tiny fake page
  const els: Record<string, any> = {};
  for (const id of ["cm", "cv", "cw"]) els[id] = { value: "", on: {} as any, addEventListener(_: string, f: any) { this.on.input = f; } };
  els.csum = { innerHTML: "" };
  new Function("document", script)({ getElementById: (id: string) => els[id] });
  els.cm.value = "3"; els.cv.value = "400"; els.cw.value = "30"; els.cm.on.input();
  assert.match(els.csum.innerHTML, /£360 a week/);
  assert.match(els.csum.innerHTML, /£18,720 over a year/);
  els.cw.value = "150"; els.cw.on.input();
  assert.match(els.csum.innerHTML, /Fill in your three numbers/);
});

test("HWB-020: the page counts opens with only its row id, never the private link", async () => {
  resetProspectViewLimitForTests();
  const p = await createProspectPage("admin:t", { businessName: "Count Co", trade: "plumber", facts: [], sampleEnquiries: samples });
  const html = await (await app.request(`/p/${p.token}`)).text();
  const script = html.match(/<script>([\s\S]*?)<\/script>/g)!.map((s) => s.slice(8, -9)).find((s) => s.includes("posthog"))!;
  assert.ok(script, "the page has the open-count script");
  assert.ok(!html.includes(p.token) || !script.includes(p.token), "the token is not in the script");
  assert.ok(script.includes(JSON.stringify(p.id)), "carries the page row id");
  assert.ok(!/location|document\.referrer|document\.URL|pathname|href/.test(script), "never reads the address");
  assert.ok(!script.includes("Count Co") && !script.includes("plumber"), "no business name or trade");
  // run it against fakes: with a key it sends one event whose payload holds only the id; without a key it sends nothing
  const run = async (analytics: any) => {
    const sent: any[] = [];
    const fake = async (url: string, init?: any) => {
      if (url === "/analytics.json") return { ok: true, json: async () => analytics };
      sent.push({ url, body: JSON.parse(init.body), referrerPolicy: init.referrerPolicy, credentials: init.credentials });
      return { ok: true };
    };
    new Function("navigator", "fetch", "window", script)({ doNotTrack: null }, fake, {});
    await new Promise((r) => setTimeout(r, 20));
    return sent;
  };
  const withKey = await run({ posthogKey: "phc_abc123" });
  assert.equal(withKey.length, 1);
  assert.equal(withKey[0].url, "https://eu.i.posthog.com/i/v0/e/");
  assert.equal(withKey[0].body.event, "prospect_page_opened");
  assert.deepEqual(withKey[0].body.properties, { page: p.id, $process_person_profile: false });
  assert.ok(!JSON.stringify(withKey[0]).includes(p.token));
  assert.equal(withKey[0].referrerPolicy, "no-referrer");
  assert.equal(withKey[0].credentials, "omit");
  assert.equal((await run({})).length, 0, "analytics off: nothing sent");
  // Do Not Track: never even asks for the key
  let asked = false;
  new Function("navigator", "fetch", "window", script)({ doNotTrack: "1" }, async () => { asked = true; return { ok: false }; }, {});
  assert.equal(asked, false);
});
