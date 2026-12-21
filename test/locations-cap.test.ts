// Locations 5/6: usage is counted for the whole business; a location can have an optional monthly cap that flags, never blocks.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";
process.env.RESEND_API_KEY = "test-key";

const { getPool, closePool, withTenant, withAdmin, one, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { createTenant } = await import("../src/onboarding.js");
const { createLocation, listLocations } = await import("../src/tenants.js");
const { ingest } = await import("../src/ingest.js");
const { setLocationCap, businessEnquiriesThisMonth, locationEnquiriesThisMonth } = await import("../src/locations.js");
const { clients } = await import("../src/integrations/index.js");
const { releaseQueue } = await import("../src/jobs/queue.js");

const emails: { to: string; subject: string }[] = [];
clients.email = { send: async (m) => { emails.push({ to: m.to, subject: m.subject }); return { id: "e" }; }, check: async () => ({ ok: true, detail: "" }) };

let A: string, B: string, west: string, def: string;
before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  A = (await createTenant({ slug: "cj-hole", name: "CJ Hole", pack: "trades", owner: { name: "Charlotte", email: "owner@cj.example" } })).id;
  B = (await createTenant({ slug: "other", name: "Other", pack: "trades", owner: { name: "Olu" } })).id;
  await withTenant(A, async (db) => {
    west = (await createLocation(db, A, "admin", { name: "Westbury Park" })).id;
    def = (await listLocations(db)).find((l) => l.is_default)!.id;
    await db.query("insert into channel_connections (tenant_id, kind, external_id, location_id) values (app_current_tenant(), 'whatsapp', 'num-west', $1)", [west]);
    await db.query("insert into channel_connections (tenant_id, kind, external_id) values (app_current_tenant(), 'whatsapp', 'num-main')");
  });
});
after(async () => { await releaseQueue(); await closePool(); });

let n = 0;
const enquiry = (tenant: string, loc: string | null) => ingest(tenant, {
  channel: "whatsapp", channelMessageId: `m${++n}`, from: { name: `Sam ${n}`, phone: `+4477009${String(n).padStart(5, "0")}` }, text: "Hello, can you quote?", receivedAt: new Date().toISOString(),
} as any, loc);
const overCap = async () => (await withTenant(A, (db) => many<any>(db, "select over_cap from conversations where location_id = $1 order by created_at", [west]))).map((r) => r.over_cap);

test("with a cap of 2 at one location, the third enquiry that month is flagged, and nothing is blocked", async () => {
  await withTenant(A, (db) => setLocationCap(db, A, "owner", west, 2));
  for (let i = 0; i < 3; i++) await enquiry(A, west);
  assert.deepEqual(await overCap(), [false, false, true]);
  const lines = await withAdmin((db) => many<any>(db, "select action, detail from audit_log where tenant_id = $1 and action like 'location.%cap%' order by id", [A]));
  assert.deepEqual(lines.map((l) => l.action), ["location.cap_set", "location.cap_reached", "location.over_cap"]);
  assert.ok(lines.every((l) => !l.detail || !("name" in l.detail)), "no names in audit detail");
  assert.equal((await withTenant(A, (db) => one<any>(db, "select count(*)::int as n from messages m join conversations c on c.id = m.conversation_id where c.location_id = $1", [west]))).n, 3, "all three were taken in");
});

test("the owner is told once, when the cap is reached", async () => {
  assert.equal(emails.filter((e) => e.to === "owner@cj.example" && /monthly enquiry limit/.test(e.subject)).length, 1);
});

test("the business total, not the location, is what the allowance counts; no cap means no limit", async () => {
  for (let i = 0; i < 4; i++) await enquiry(A, def);
  assert.equal(await withTenant(A, (db) => businessEnquiriesThisMonth(db)), 7);
  assert.equal(await withTenant(A, (db) => locationEnquiriesThisMonth(db, west)), 3);
  assert.equal(await withTenant(A, (db) => locationEnquiriesThisMonth(db, def)), 4);
  const flagged = await withTenant(A, (db) => one<any>(db, "select count(*)::int as n from conversations where location_id = $1 and over_cap", [def]));
  assert.equal(flagged.n, 0);
  // Taking the cap off stops the flagging.
  await withTenant(A, (db) => setLocationCap(db, A, "owner", west, null));
  await enquiry(A, west);
  assert.equal((await overCap()).filter(Boolean).length, 1);
});

test("a cap must be a whole number of at least 1, and another business can't set it", async () => {
  await assert.rejects(withTenant(A, (db) => setLocationCap(db, A, "owner", west, 0)));
  await assert.rejects(withTenant(A, (db) => setLocationCap(db, A, "owner", west, 1.5)));
  await assert.rejects(withTenant(B, (db) => setLocationCap(db, B, "owner", west, 5)), /No such location/);
  assert.equal(await withTenant(B, (db) => businessEnquiriesThisMonth(db)), 0, "business B's count is its own");
});
