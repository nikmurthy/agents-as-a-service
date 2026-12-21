// Locations 3/6: per-location hours, slot length and calendar, falling back to the business setting. Code decides, not prompts.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";

const { getPool, closePool, withTenant, one } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { createTenant } = await import("../src/onboarding.js");
const { createLocation, listLocations, loadTenant } = await import("../src/tenants.js");
const { updateLocationSettings } = await import("../src/locations.js");
const { availability, isFree } = await import("../src/calendar.js");
const { clients } = await import("../src/integrations/index.js");
const { encryptJson } = await import("../src/crypto.js");
const { fakeGoogle } = await import("./fakes.js");

const google = fakeGoogle();
clients.google = google.client;

let A: string, B: string, west: string, clifton: string, def: string;
// A Monday well ahead, so "nothing in the next two hours" never gets in the way.
const monday = (() => { const d = new Date(Date.now() + 14 * 86400_000); while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); })();
const saturday = (() => { const d = new Date(monday + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 5); return d.toISOString().slice(0, 10); })();

before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  A = (await createTenant({ slug: "cj-hole", name: "CJ Hole", pack: "trades", owner: { name: "Charlotte" } })).id;
  B = (await createTenant({ slug: "other", name: "Other", pack: "trades", owner: { name: "Olu" } })).id;
  await withTenant(A, async (db) => {
    await db.query(
      "insert into channel_connections (tenant_id, kind, external_id, label, secret_ciphertext) values (app_current_tenant(), 'google_calendar', 'main-cal', 'Main', $1)",
      [encryptJson({ access_token: "a", refresh_token: "r", expires_at: Date.now() + 3600_000 })]);
    // The business works Monday to Friday, 08:00 to 17:00.
    await db.query("update tenants set settings = jsonb_set(settings, '{workingHours}', '{\"days\":[1,2,3,4,5],\"start\":\"08:00\",\"end\":\"17:00\"}')");
    west = (await createLocation(db, A, "admin", { name: "Westbury Park" })).id;
    clifton = (await createLocation(db, A, "admin", { name: "Clifton" })).id;
    def = (await listLocations(db)).find((l) => l.is_default)!.id;
  });
  // Westbury: Monday to Saturday, 09:00 to 13:00. Clifton: nothing set, so the business hours.
  await withTenant(A, (db) => updateLocationSettings(db, A, "admin", west, { workingHours: { days: [1, 2, 3, 4, 5, 6], start: "09:00", end: "13:00" }, slotMinutes: 60 }));
});
after(closePool);

const slot = (day: string, from: string, to: string) => ({ start: `${day}T${from}`, end: `${day}T${to}` });
const free = async (loc: string | null, s: { start: string; end: string }) => withTenant(A, async (db) => isFree(db, await loadTenant(db, A), new Date(), s, loc));

test("a slot valid at one location is rejected at the other", async () => {
  // 15:00 Monday is inside the business hours (Clifton, no override) but after Westbury closes at 13:00.
  assert.equal(await free(clifton, slot(monday, "15:00", "16:00")), true);
  assert.equal(await free(west, slot(monday, "15:00", "16:00")), false);
  // Saturday morning: Westbury opens, the business (and so Clifton) does not.
  assert.equal(await free(west, slot(saturday, "10:00", "11:00")), true);
  assert.equal(await free(clifton, slot(saturday, "10:00", "11:00")), false);
});

test("a location with no override uses the business hours; so does no location at all", async () => {
  assert.equal(await free(def, slot(monday, "08:00", "09:00")), true);
  assert.equal(await free(null, slot(monday, "16:00", "17:00")), true);
  assert.equal(await free(null, slot(saturday, "10:00", "11:00")), false);
});

test("the location's slot length decides the times offered", async () => {
  const t = await withTenant(A, async (db) => availability(db, await loadTenant(db, A), new Date(), { durationMinutes: 60, fromDate: monday, toDate: monday, locationId: west }));
  assert.deepEqual(t.map((s) => s.start.slice(11)), ["09:00", "10:00", "11:00", "12:00"]);
  const u = await withTenant(A, async (db) => availability(db, await loadTenant(db, A), new Date(), { durationMinutes: 60, fromDate: monday, toDate: monday, locationId: clifton }));
  assert.equal(u[0]!.start.slice(11), "08:00");
  assert.equal(u[1]!.start.slice(11), "08:30", "the business default is every half hour");
});

test("a location's own calendar is the one that is read, and a hold there blocks only that location", async () => {
  await withTenant(A, (db) => updateLocationSettings(db, A, "admin", clifton, { calendarId: "clifton-cal" }));
  // Busy in Clifton's own calendar 10:00-11:00 Monday; the main calendar is clear.
  await google.client.insertEvent("t", "clifton-cal", { summary: "Busy", start: { dateTime: `${monday}T10:00:00`, timeZone: "Europe/London" }, end: { dateTime: `${monday}T11:00:00`, timeZone: "Europe/London" } } as any);
  assert.equal(await free(clifton, slot(monday, "10:00", "11:00")), false);
  assert.equal(await free(def, slot(monday, "10:00", "11:00")), true);
});

test("settings are checked, change is audited without values, and another business can't touch the location", async () => {
  await assert.rejects(withTenant(A, (db) => updateLocationSettings(db, A, "admin", west, { workingHours: { days: [1], start: "17:00", end: "09:00" } })));
  await assert.rejects(withTenant(A, (db) => updateLocationSettings(db, A, "admin", west, { phone: "07700 900123", wat: 1 })));
  await withTenant(A, (db) => updateLocationSettings(db, A, "admin", west, { workingHours: { days: [1, 2, 3, 4, 5, 6], start: "09:00", end: "13:00" }, slotMinutes: 60, phone: "07700 900123" }));
  const a = await withTenant(A, (db) => one<any>(db, "select detail from audit_log where action = 'location.settings_changed' order by id desc limit 1"));
  assert.deepEqual(a.detail.fields.sort(), ["phone", "slotMinutes", "workingHours"]);
  assert.ok(!JSON.stringify(a.detail).includes("07700"), "no phone number in the audit detail");
  await assert.rejects(withTenant(B, (db) => updateLocationSettings(db, B, "admin", west, { slotMinutes: 15 })), /No such location/);
  assert.equal((await withTenant(B, (db) => listLocations(db))).length, 1);
});
