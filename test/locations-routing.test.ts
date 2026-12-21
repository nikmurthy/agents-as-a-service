// Locations 2/6: an enquiry lands in the location its channel belongs to; an unmapped channel lands in the default.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";

const { getPool, closePool, withTenant, withAdmin, one } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { createTenant } = await import("../src/onboarding.js");
const { createLocation, listLocations } = await import("../src/tenants.js");
const { ingest } = await import("../src/ingest.js");
const { businessForNumber } = await import("../src/whatsapp-business.js");

let A: string, B: string, west: string, def: string;
before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  A = (await createTenant({ slug: "cj-hole", name: "CJ Hole", pack: "trades", owner: { name: "Charlotte" } })).id;
  B = (await createTenant({ slug: "other", name: "Other", pack: "trades", owner: { name: "Olu" } })).id;
  west = (await withTenant(A, (db) => createLocation(db, A, "admin", { name: "Westbury Park" }))).id;
  def = (await withTenant(A, (db) => listLocations(db))).find((l) => l.is_default)!.id;
  await withTenant(A, async (db) => {
    await db.query("insert into channel_connections (tenant_id, kind, external_id, location_id) values (app_current_tenant(), 'whatsapp', 'num-west', $1)", [west]);
    await db.query("insert into channel_connections (tenant_id, kind, external_id) values (app_current_tenant(), 'whatsapp', 'num-main')");
  });
});
after(closePool);

const msg = (id: string, phone: string): any => ({
  channel: "whatsapp", channelMessageId: id, from: { name: "Sam", phone }, text: "Hello, can you quote?", receivedAt: new Date().toISOString(),
});
const locationOf = (tenant: string, id: string) => withTenant(tenant, (db) => one<any>(db,
  "select c.location_id from conversations c join messages m on m.conversation_id = c.id where m.channel_message_id = $1", [id]));

test("each number's enquiries land in its own location, and an unmapped one lands in the default", async () => {
  const w = await businessForNumber("num-west");
  const m = await businessForNumber("num-main");
  assert.equal(w!.locationId, west);
  assert.equal(m!.locationId, null);
  await ingest(A, msg("w1", "+447700900001"), w!.locationId);
  await ingest(A, msg("m1", "+447700900002"), m!.locationId);
  await ingest(A, msg("u1", "+447700900003"));
  assert.equal((await locationOf(A, "w1")).location_id, west);
  assert.equal((await locationOf(A, "m1")).location_id, def);
  assert.equal((await locationOf(A, "u1")).location_id, def);
});

test("a channel can't point at another business's location", async () => {
  await assert.rejects(withTenant(B, (db) => db.query(
    "insert into channel_connections (tenant_id, kind, external_id, location_id) values (app_current_tenant(), 'whatsapp', 'num-x', $1)", [west])));
});
