// Test businesses, new features in testing, and business-to-business referrals. Wipes TEST_DATABASE_URL.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";
process.env.WA_APP_SECRET = "x"; process.env.WA_VERIFY_TOKEN = "x"; process.env.GOOGLE_CLIENT_ID = "x"; process.env.GOOGLE_CLIENT_SECRET = "x";

const { getPool, closePool, withTenant, withAdmin, one, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { syncAgents } = await import("../src/cli/agents-sync.js");
const { createTenant } = await import("../src/onboarding.js");
const { releaseQueue } = await import("../src/jobs/queue.js");
const { app } = await import("../src/app.js");
const { createTestBusiness } = await import("../src/test-business.js");
const { featuresFor, setFeatureMode } = await import("../src/features.js");
const { integrationsFor } = await import("../src/integration-access.js");
const { sendOutbox } = await import("../src/outbox.js");
const { platformReport } = await import("../src/reports.js");
const { markPaying, rewardDue, referralSummary } = await import("../src/referrals.js");

let A: string;
before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  await syncAgents(() => {});
  A = (await createTenant({ slug: "ref-a", name: "Ref A", pack: "trades", owner: { name: "Ana", email: "ana@a.example", whatsapp: "07700 900021" } })).id;
});
after(async () => { await releaseQueue(); await closePool(); });

test("test business: made-up customers, new features and hidden integrations on, nothing ever sent, left out of platform numbers", async () => {
  const t = await createTestBusiness("nik@platform.example");
  const row = await withAdmin((db) => one<any>(db, "select is_test, status from tenants where id = $1", [t.id]));
  assert.equal(row.is_test, true); assert.equal(row.status, "watching");
  assert.equal((await withTenant(t.id, (db) => many(db, "select 1 from conversations"))).length, 3);
  assert.equal((await featuresFor(t.id)).referrals, true, "new features are on for test businesses");
  assert.equal((await featuresFor(A)).referrals, false, "and off for everyone else while testing");
  assert.equal((await integrationsFor(t.id)).xero, true); assert.equal((await integrationsFor(A)).xero, false);

  const d = await withTenant(t.id, async (db) => {
    const conv = await one<{ id: string }>(db, "select id from conversations limit 1");
    return one<{ id: string }>(db, `insert into drafts (tenant_id, conversation_id, kind, reply_route, body, original_body, status, decided_at)
      values (app_current_tenant(), $1, 'reply', 'email', 'Hi', 'Hi', 'approved', now()) returning id`, [conv!.id]);
  });
  await sendOutbox(t.id, d!.id);
  const ob = await withTenant(t.id, (db) => one<any>(db, "select status, error from outbox where draft_id = $1", [d!.id]));
  assert.equal(ob.status, "failed"); assert.match(ob.error, /test business/);

  const rep = await platformReport(4);
  assert.ok(!rep.businesses.some((b: any) => b.id === t.id), "test businesses aren't in the platform numbers");

  await setFeatureMode("referrals", "everyone", "nik@platform.example");
  assert.equal((await featuresFor(A)).referrals, true);
  await setFeatureMode("referrals", "testing", "nik@platform.example");
});

test("referrals: sign-up through a business's link, linked when set up, both rewarded once paying; no names shown; other businesses can't see", async () => {
  const code = (await withAdmin((db) => one<{ referral_code: string }>(db, "select referral_code from tenants where id = $1", [A])))!.referral_code;
  const join = (email: string, ref = code) => app.request("/waitlist", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, ref }) });
  assert.equal((await join("bo@b.example")).status, 200);
  assert.equal((await join("ana@a.example")).status, 200, "the owner signing up themselves");
  assert.equal((await join("bo@b.example")).status, 200, "the same person twice");
  let s = await referralSummary(A);
  assert.equal(s.signed_up, 1, "only the new person counts");
  assert.match(s.link, new RegExp(`heyworkbot\\.com/\\?ref=${code}$`));
  assert.ok(!JSON.stringify(s).includes("bo@b.example"), "the referrer never sees who signed up");

  const B = (await createTenant({ slug: "ref-b", name: "Ref B", pack: "trades", owner: { name: "Bo", email: "bo@b.example" } })).id;
  s = await referralSummary(A);
  assert.equal(s.set_up, 1);

  let r = await markPaying(B, "nik@platform.example");
  assert.equal(r.rewarded, null, "no reward until the team sets the number");
  const bonus = (id: string) => withAdmin((db) => one<{ bonus_enquiries: number }>(db, "select bonus_enquiries from tenants where id = $1", [id])).then((x) => x!.bonus_enquiries);
  assert.equal(await bonus(A), 0);

  await withAdmin((db) => db.query("insert into platform_settings (key, value) values ('referrals', '{\"enquiries\": 20}')"));
  assert.equal(await rewardDue("nik@platform.example"), 20);
  assert.equal(await bonus(A), 20); assert.equal(await bonus(B), 20);
  await rewardDue("nik@platform.example");
  await markPaying(B, "nik@platform.example");
  assert.equal(await bonus(A), 20, "rewarded once");
  s = await referralSummary(A);
  assert.equal(s.paying, 1); assert.equal(s.earned, 20); assert.equal(s.bonusEnquiries, 20);

  assert.equal((await withTenant(B, (db) => many(db, "select * from referrals"))).length, 0, "B can't see A's referrals");
  const audits = await withTenant(A, (db) => many<any>(db, "select detail from audit_log where action like 'referral.%'"));
  assert.ok(audits.length >= 3 && audits.every((a) => !JSON.stringify(a.detail ?? {}).includes("@")));
});
