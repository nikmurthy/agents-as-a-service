// Prospect pages (HWB-038). Needs a throwaway Postgres in TEST_DATABASE_URL: it is wiped.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";
process.env.WA_APP_SECRET = "x"; process.env.WA_VERIFY_TOKEN = "x"; process.env.GOOGLE_CLIENT_ID = "x"; process.env.GOOGLE_CLIENT_SECRET = "x";

const { getPool, closePool, withTenant, withAdmin, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { createTenant } = await import("../src/onboarding.js");
const { releaseQueue } = await import("../src/jobs/queue.js");
const { createProspectPage, pageByToken, expireOldPages, listProspectPages } = await import("../src/prospect-pages.js");

let A: string;
before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  A = (await createTenant({ slug: "pp-a", name: "PP A", pack: "trades", owner: { name: "Ann", whatsapp: "07700 900021" } })).id;
});
after(async () => { await releaseQueue(); await closePool(); });

const input = { businessName: "Rose Hair Studio", trade: "hairdresser", facts: [{ value: "Open Tuesday to Saturday", source: "from your website" }], sampleEnquiries: [] };

test("a business's own session cannot read or write prospect pages", async () => {
  await createProspectPage("admin:test@heyworkbot.com", input);
  await assert.rejects(withTenant(A, (db) => many(db, "select id from prospect_pages")), /permission denied/);
  await assert.rejects(withTenant(A, (db) => db.query("insert into prospect_pages (token, business_name, trade, created_by) values ($1, 'x', 'y', 'z')", ["t".repeat(30)])), /permission denied/);
});

test("the private link works for a valid token and not for an unknown, short or expired one", async () => {
  const p = await createProspectPage("admin:test@heyworkbot.com", input);
  assert.ok(p.token.length >= 24);
  assert.equal((await pageByToken(p.token))?.business_name, "Rose Hair Studio");
  assert.equal(await pageByToken("x".repeat(30)), undefined);
  assert.equal(await pageByToken("short"), undefined);
  assert.equal(await pageByToken(p.token, new Date(Date.now() + 31 * 86_400_000)), undefined, "expired after 30 days");
  assert.ok((await expireOldPages(new Date(Date.now() + 31 * 86_400_000))) >= 1);
  assert.equal(await pageByToken(p.token), undefined, "marked expired");
});

test("a claimed page stops working", async () => {
  const p = await createProspectPage("admin:test@heyworkbot.com", input);
  await withAdmin((db) => db.query("update prospect_pages set status = 'claimed', claimed_tenant_id = $2 where id = $1", [p.id, A]));
  assert.equal(await pageByToken(p.token), undefined);
});

test("creating a page is audited with counts only, no business text", async () => {
  await createProspectPage("admin:test@heyworkbot.com", { ...input, businessName: "Secretly Named Salon" });
  const rows = await withAdmin((db) => many<any>(db, "select actor, detail from audit_log where action = 'prospect_page.created'"));
  assert.ok(rows.length >= 1);
  assert.ok(!JSON.stringify(rows).match(/Secretly|Rose Hair|Tuesday/));
  assert.deepEqual(Object.keys(rows[0].detail).sort(), ["facts", "samples"]);
  assert.ok((await listProspectPages()).length >= 1);
});

test("HWB-015: corrections: valid token adds one, bad token, unknown fact and the 21st are refused, tenants cannot read them, audit has no note", async () => {
  const { addCorrection, listCorrections } = await import("../src/prospect-pages.js");
  const { prospectPageHtml } = await import("../src/prospect-page-html.js");
  const { app } = await import("../src/app.js");
  const p = await createProspectPage("admin:test@heyworkbot.com", { ...input, facts: [{ value: "Open Tuesday to Saturday", source: "from your website" }, { value: "Covers Leeds", source: "from your website" }] });
  const secret = "We are closed <b>Saturdays</b> SECRETNOTE";
  assert.equal(await addCorrection(p.token, "0", secret), "ok");
  assert.equal(await addCorrection("x".repeat(30), "0", "hi"), "ended");
  assert.equal(await addCorrection(p.token, "5", "hi"), "invalid", "no such fact");
  assert.equal(await addCorrection(p.token, "abc", "hi"), "invalid");
  assert.equal(await addCorrection(p.token, "0", "x".repeat(501)), "invalid");
  assert.equal(await addCorrection(p.token, "0", "  "), "invalid");
  for (let i = 1; i < 20; i++) assert.equal(await addCorrection(p.token, "1", `note ${i}`), "ok");
  assert.equal(await addCorrection(p.token, "1", "one too many"), "too_many");
  assert.equal((await listCorrections(p.id)).length, 20);
  // expired and claimed pages refuse
  const q = await createProspectPage("admin:test@heyworkbot.com", input);
  await withAdmin((db) => db.query("update prospect_pages set status = 'claimed' where id = $1", [q.id]));
  assert.equal(await addCorrection(q.token, "0", "hi"), "ended");
  // a business's session can't read them
  await assert.rejects(withTenant(A, (db) => many(db, "select id from prospect_corrections")), /permission denied/);
  // audit: ids only
  const rows = await withAdmin((db) => many<any>(db, "select detail from audit_log where action = 'prospect_page.correction_added' and entity_id = $1", [p.id]));
  assert.equal(rows.length, 20);
  assert.ok(!JSON.stringify(rows).includes("SECRETNOTE"));
  // page: a button per fact, a correction shown as plain text
  const html = prospectPageHtml(p, [{ fact_key: "0", note: secret }]);
  assert.equal((html.match(/class="wrong"/g) ?? []).length, 1, "the corrected fact shows the thanks, the other keeps its button");
  assert.ok(html.includes("Thanks, we will use your version"));
  assert.ok(!html.includes("<b>Saturdays"), "note escaped");
  const fresh = prospectPageHtml(p, []);
  assert.equal((fresh.match(/class="wrong"/g) ?? []).length, 2);
  // route: same answer shape for a bad link
  const bad = await app.request(`/p/${"y".repeat(30)}/corrections`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fact: "0", note: "hi" }) });
  assert.equal(bad.status, 404);
  const nobody = await app.request(`/p/${p.token}/corrections`, { method: "POST", headers: { "content-type": "application/json" }, body: "nope" });
  assert.equal(nobody.status, 400);
});

const { claimProspectPage, packForTrade } = await import("../src/prospect-pages.js");
const { app } = await import("../src/app.js");

test("HWB-042: claiming a page makes one watching business with the page's services and hours, and a second claim makes nothing", async () => {
  const p = await createProspectPage("admin:test@heyworkbot.com", {
    ...input, businessName: "Claim Me Hair",
    facts: [
      { value: "Cut and finish", source: "from your website", kind: "service", price: "£40" },
      { value: "Open Tuesday to Saturday, 9 to 5", source: "from your website", kind: "hours", hours: { days: [2, 3, 4, 5, 6], start: "09:00", end: "17:00" } },
      { value: "We cover BS1 and BS2", source: "from your website", kind: "area" },
    ],
    sampleEnquiries: [{ enquiry: "Do you do colour?", reply: "Yes, tell me when suits." }],
  });
  const r = await claimProspectPage(p.token, { name: "Rose Owner", email: "Rose@Example.com" });
  assert.equal(r.kind, "claimed");
  const tenantId = (r as any).tenantId as string;
  const t = await withAdmin((db) => many<any>(db, "select name, status, pack, settings from tenants where id = $1", [tenantId]));
  assert.equal(t[0].status, "watching");
  assert.equal(t[0].pack, "practitioner");
  assert.deepEqual(t[0].settings.services, [{ name: "Cut and finish", price: "£40" }]);
  assert.deepEqual(t[0].settings.workingHours, { days: [2, 3, 4, 5, 6], start: "09:00", end: "17:00" });
  assert.deepEqual(t[0].settings.serviceArea, ["BS1", "BS2"]);
  const page = await withAdmin((db) => many<any>(db, "select status, claimed_tenant_id from prospect_pages where id = $1", [p.id]));
  assert.deepEqual(page[0], { status: "claimed", claimed_tenant_id: tenantId });
  const au = await withAdmin((db) => many<any>(db, "select detail from audit_log where action = 'prospect_page.claimed' and entity_id = $1", [p.id]));
  assert.equal(au.length, 1);
  assert.ok(!JSON.stringify(au).match(/Rose|Claim Me|example\.com/i));
  await withTenant(tenantId, async (db) => {
    assert.equal((await many(db, "select 1 from messages")).length, 0);
    assert.equal((await many(db, "select 1 from drafts")).length, 0);
  });
  const before = (await withAdmin((db) => many(db, "select id from tenants"))).length;
  assert.equal((await claimProspectPage(p.token, { name: "Someone Else", email: "else@example.com" })).kind, "already");
  assert.equal((await withAdmin((db) => many(db, "select id from tenants"))).length, before);
});

test("HWB-042: a bad name or email creates nothing and leaves the page open; the form route works end to end", async () => {
  const p = await createProspectPage("admin:test@heyworkbot.com", { ...input, businessName: "Form Salon" });
  assert.equal((await claimProspectPage(p.token, { name: "R", email: "nope" })).kind, "invalid");
  assert.ok(await pageByToken(p.token), "still open");
  const bad = await app.request(`/p/${p.token}/claim`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "fly-client-ip": "10.9.9.1" }, body: "name=Rose&email=nope" });
  assert.equal(bad.status, 400);
  const ok = await app.request(`/p/${p.token}/claim`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "fly-client-ip": "10.9.9.2" }, body: "name=Rose+Owner&email=form%40example.com" });
  assert.equal(ok.status, 200);
  assert.match(await ok.text(), /Thanks, we have it/);
  assert.equal(await pageByToken(p.token), undefined);
});

test("HWB-042: the page's trade picks the closest pack in code", () => {
  assert.equal(packForTrade("Carpet fitter"), "flooring");
  assert.equal(packForTrade("hairdresser"), "practitioner");
  assert.equal(packForTrade("plumber"), "trades");
});
