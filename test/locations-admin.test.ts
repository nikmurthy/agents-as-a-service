// Locations 6/6: the admin panel shows each business with its branches under it; owners add, rename and switch off locations.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { SignJWT } from "jose";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";
process.env.PUBLIC_BASE_URL = "https://platform.example";
process.env.SUPABASE_JWT_SECRET = "test-jwt-secret-test-jwt-secret-test";

const { getPool, closePool, withTenant, withAdmin, one, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { createTenant } = await import("../src/onboarding.js");
const { listLocations } = await import("../src/tenants.js");
const { ingest } = await import("../src/ingest.js");
const { app } = await import("../src/app.js");
const { releaseQueue } = await import("../src/jobs/queue.js");

const key = new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET);
const USERS = {
  owner: { sub: "00000000-0000-4000-8000-0000000000a1", email: "owner@cj.example" },
  staff: { sub: "00000000-0000-4000-8000-0000000000a2", email: "west@cj.example" },
  otherOwner: { sub: "00000000-0000-4000-8000-0000000000b1", email: "owner@other.example" },
  admin: { sub: "00000000-0000-4000-8000-0000000000c1", email: "nik@platform.example" },
};
async function api(who: keyof typeof USERS, method: string, path: string, body?: unknown) {
  const t = await new SignJWT({ email: USERS[who].email, aal: "aal2" }).setProtectedHeader({ alg: "HS256" }).setSubject(USERS[who].sub)
    .setAudience("authenticated").setIssuedAt().setExpirationTime("1h").sign(key);
  const res = await app.request(`/api${path}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${t}` }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : undefined };
}

let A: string, B: string, westId: string;
before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  A = (await createTenant({ slug: "cj-hole", name: "CJ Hole", pack: "trades", owner: { name: "Charlotte", email: USERS.owner.email } })).id;
  B = (await createTenant({ slug: "other", name: "Other", pack: "trades", owner: { name: "Olu", email: USERS.otherOwner.email } })).id;
  await withAdmin((db) => db.query("insert into platform_admins (user_id, email) values ($1, $2)", [USERS.admin.sub, USERS.admin.email]));
  await api("owner", "GET", "/me");   // links the owner's login to their membership
});
after(async () => { await releaseQueue(); await closePool(); });

test("a business with Westbury and another branch shows both under it, and adding one writes an audit entry", async () => {
  const w = await api("owner", "POST", `/businesses/${A}/locations`, { name: "Westbury Park" });
  assert.equal(w.status, 201);
  westId = w.json.location.id;
  assert.equal((await api("owner", "POST", `/businesses/${A}/locations`, { name: "Clifton" })).status, 201);
  for (const who of ["admin", "owner"] as const) {
    const list = await api(who, "GET", "/businesses");
    const cj = list.json.businesses.find((b: any) => b.id === A);
    assert.deepEqual(cj.locations.map((l: any) => l.name), ["CJ Hole", "Clifton", "Westbury Park"], who);
    assert.equal(cj.locations[0].isDefault, true);
  }
  const detail = await api("owner", "GET", `/businesses/${A}`);
  assert.equal(detail.json.locations.length, 3);
  const lines = await withAdmin((db) => many<any>(db, "select action, detail from audit_log where tenant_id = $1 and action = 'location.created'", [A]));
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => !l.detail || !("name" in l.detail)), "no names in audit detail");
});

test("staff see their own location's name, not the others", async () => {
  await withTenant(A, (db) => db.query("insert into tenant_members (tenant_id, name, email, role, location_id) values (app_current_tenant(), 'Wes', $1, 'staff', $2)", [USERS.staff.email, westId]));
  const detail = await api("staff", "GET", `/businesses/${A}`);
  assert.deepEqual(detail.json.locations.map((l: any) => l.name), ["Westbury Park"]);
  const list = await api("staff", "GET", "/businesses");
  assert.deepEqual(list.json.businesses[0].locations.map((l: any) => l.name), ["Westbury Park"]);
});

test("a location can be renamed and switched off; the main one can't be, and staff can't change any", async () => {
  assert.equal((await api("owner", "PUT", `/businesses/${A}/locations/${westId}`, { name: "Westbury-on-Trym" })).json.location.name, "Westbury-on-Trym");
  assert.equal((await api("staff", "PUT", `/businesses/${A}/locations/${westId}`, { name: "Nope" })).status, 403);
  assert.equal((await api("staff", "POST", `/businesses/${A}/locations`, { name: "Nope" })).status, 403);
  assert.equal((await api("owner", "POST", `/businesses/${A}/locations`, { name: "  " })).status, 400);
  const def = (await withTenant(A, (db) => listLocations(db))).find((l) => l.is_default)!;
  assert.equal((await api("owner", "PUT", `/businesses/${A}/locations/${def.id}`, { active: false })).status, 409);
  assert.equal((await api("owner", "PUT", `/businesses/${A}/locations/${westId}`, { active: false })).json.location.active, false);
  const actions = (await withAdmin((db) => many<any>(db, "select action from audit_log where tenant_id = $1 and action like 'location.%' order by id", [A]))).map((r) => r.action);
  assert.ok(actions.includes("location.renamed") && actions.includes("location.switched_off"));
});

test("a switched-off location takes no new enquiries: they go to the main location", async () => {
  await ingest(A, { channel: "whatsapp", channelMessageId: "off1", from: { name: "Sam", phone: "+447700900111" }, text: "Hello", receivedAt: new Date().toISOString() } as any, westId);
  const def = (await withTenant(A, (db) => listLocations(db))).find((l) => l.is_default)!;
  const c = await withTenant(A, (db) => one<any>(db, "select location_id from conversations"));
  assert.equal(c.location_id, def.id);
  assert.equal((await api("owner", "PUT", `/businesses/${A}/locations/${westId}`, { active: true })).json.location.active, true);
});

test("another business can't see or change this one's locations", async () => {
  assert.equal((await api("otherOwner", "POST", `/businesses/${A}/locations`, { name: "Sneaky" })).status, 404);
  assert.equal((await api("otherOwner", "PUT", `/businesses/${A}/locations/${westId}`, { name: "Sneaky" })).status, 404);
  assert.equal((await api("otherOwner", "PUT", `/businesses/${B}/locations/${westId}`, { name: "Sneaky" })).status, 404);
  const list = await api("otherOwner", "GET", "/businesses");
  assert.deepEqual(list.json.businesses.map((b: any) => b.locations.map((l: any) => l.name)), [["Other"]]);
});
