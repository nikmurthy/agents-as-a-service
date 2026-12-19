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
