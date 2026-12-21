// Locations: a business (parent) has named locations (children). Every business has a default one, existing rows
// point at it, and one business can never see or use another's locations.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";

const { getPool, closePool, withTenant, withAdmin, one, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { createTenant } = await import("../src/onboarding.js");
const { listLocations, createLocation, renameLocation } = await import("../src/tenants.js");

let A: string, B: string;
before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  A = (await createTenant({ slug: "cj-hole", name: "CJ Hole", pack: "trades", owner: { name: "Charlotte" } })).id;
  B = (await createTenant({ slug: "other", name: "Other", pack: "trades", owner: { name: "Olu" } })).id;
});
after(closePool);

test("a new business gets one default location named after it, and its owner sits in it", async () => {
  const locs = await withTenant(A, (db) => listLocations(db));
  assert.equal(locs.length, 1);
  assert.equal(locs[0]!.name, "CJ Hole");
  assert.equal(locs[0]!.is_default, true);
  const m = await withTenant(A, (db) => one<any>(db, "select location_id from tenant_members"));
  assert.equal(m.location_id, locs[0]!.id);
});

test("new conversations and bookings with no location take the default, and an explicit one is kept", async () => {
  const west = await withTenant(A, (db) => createLocation(db, A, "admin", { name: "Westbury Park" }));
  await withTenant(A, async (db) => {
    const c = await one<any>(db, "insert into contacts (tenant_id, name) values (app_current_tenant(), 'X') returning id");
    const v1 = await one<any>(db, "insert into conversations (tenant_id, contact_id) values (app_current_tenant(), $1) returning location_id", [c.id]);
    const v2 = await one<any>(db, "insert into conversations (tenant_id, contact_id, location_id) values (app_current_tenant(), $1, $2) returning location_id", [c.id, west.id]);
    const def = (await listLocations(db)).find((l) => l.is_default)!;
    assert.equal(v1.location_id, def.id);
    assert.equal(v2.location_id, west.id);
    const h = await one<any>(db, "insert into holds (tenant_id, contact_id, start_at, end_at) values (app_current_tenant(), $1, now(), now() + interval '1 hour') returning location_id", [c.id]);
    assert.equal(h.location_id, def.id);
  });
});

test("locations can be created and renamed, with an audit line each and no two sharing a slug", async () => {
  const a = await withTenant(A, (db) => createLocation(db, A, "admin", { name: "Clifton" }));
  const b = await withTenant(A, (db) => createLocation(db, A, "admin", { name: "Clifton" }));
  assert.notEqual(a.slug, b.slug);
  const r = await withTenant(A, (db) => renameLocation(db, A, "admin", a.id, "Clifton Village"));
  assert.equal(r.name, "Clifton Village");
  const lines = await withAdmin((db) => many<any>(db, "select action, detail from audit_log where tenant_id = $1 and action like 'location.%'", [A]));
  assert.ok(lines.filter((l) => l.action === "location.created").length >= 3);
  assert.ok(lines.some((l) => l.action === "location.renamed"));
  assert.ok(lines.every((l) => !l.detail || !("name" in l.detail)), "no names in audit detail");
  await assert.rejects(withTenant(A, (db) => createLocation(db, A, "admin", { name: "  " })));
});

test("business B cannot see, rename or use business A's locations", async () => {
  const aLocs = await withTenant(A, (db) => listLocations(db));
  const bLocs = await withTenant(B, (db) => listLocations(db));
  assert.equal(bLocs.length, 1);
  assert.ok(bLocs.every((l) => !aLocs.some((x) => x.id === l.id)));
  await assert.rejects(withTenant(B, (db) => renameLocation(db, B, "admin", aLocs[0]!.id, "Hacked")), /No such location/);
  assert.equal((await withTenant(A, (db) => listLocations(db)))[0]!.name, "CJ Hole");
  await assert.rejects(withTenant(B, async (db) => {
    const c = await one<any>(db, "insert into contacts (tenant_id, name) values (app_current_tenant(), 'Y') returning id");
    await db.query("insert into conversations (tenant_id, contact_id, location_id) values (app_current_tenant(), $1, $2)", [c.id, aLocs[0]!.id]);
  }), "a conversation cannot point at another business's location");
});

test("the migration backfills existing businesses (rows made before it point at the default)", async () => {
  const bad = await withAdmin((db) => one<any>(db, `select
      (select count(*)::int from conversations x left join locations l on l.id = x.location_id and l.tenant_id = x.tenant_id where l.id is null) as c,
      (select count(*)::int from tenants t where (select count(*) from locations l where l.tenant_id = t.id and l.is_default) <> 1) as t`));
  assert.equal(bad.c, 0);
  assert.equal(bad.t, 0);
});
