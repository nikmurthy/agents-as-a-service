// Quote days (b of #154): quote / measure-up visits are only offered on quote days; fitting jobs are not touched.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";

const { getPool, closePool, withTenant } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { createTenant } = await import("../src/onboarding.js");
const { createLocation, loadTenant } = await import("../src/tenants.js");
const { updateLocationSettings } = await import("../src/locations.js");
const { availability } = await import("../src/calendar.js");
const { isQuoteService } = await import("../src/quote-days.js");
const { clients } = await import("../src/integrations/index.js");
const { encryptJson } = await import("../src/crypto.js");
const { fakeGoogle } = await import("./fakes.js");

clients.google = fakeGoogle().client;

let A: string, clifton: string;
const dow = (iso: string) => new Date(iso.slice(0, 10) + "T12:00:00Z").getUTCDay();

before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  A = (await createTenant({ slug: "floors", name: "Floors", pack: "trades", owner: { name: "Charlotte" } })).id;
  await withTenant(A, async (db) => {
    await db.query(
      "insert into channel_connections (tenant_id, kind, external_id, label, secret_ciphertext) values (app_current_tenant(), 'google_calendar', 'main-cal', 'Main', $1)",
      [encryptJson({ access_token: "a", refresh_token: "r", expires_at: Date.now() + 3600_000 })]);
    await db.query("update tenants set settings = jsonb_set(settings, '{workingHours}', '{\"days\":[1,2,3,4,5],\"start\":\"08:00\",\"end\":\"17:00\"}')");
    clifton = (await createLocation(db, A, "admin", { name: "Clifton" })).id;
  });
});
after(closePool);

const setQuoteDays = (q: unknown) => withTenant(A, (db) => q === undefined
  ? db.query("update tenants set settings = settings - 'quoteDays'")
  : db.query("update tenants set settings = jsonb_set(settings, '{quoteDays}', $1::jsonb)", [JSON.stringify(q)]));
const offer = (service: string | undefined, extra: Record<string, unknown> = {}) =>
  withTenant(A, async (db) => availability(db, await loadTenant(db, A), new Date(), { durationMinutes: 60, service, limit: 500, ...extra }));

test("the service name decides what counts as a quote visit", () => {
  for (const s of ["Free quote", "Measure-up visit", "Survey", "Estimate"]) assert.equal(isQuoteService(s), true, s);
  for (const s of ["Fitting", "Floor fitting", undefined, ""]) assert.equal(isQuoteService(s), false, String(s));
});

test("with every Friday set, a quote enquiry is offered only Friday times; a fitting enquiry is unchanged", async () => {
  await setQuoteDays({ weekly: [5] });
  const quote = await offer("Free quote");
  assert.ok(quote.length > 0);
  assert.ok(quote.every((s) => dow(s.start) === 5), "only Fridays");
  const fitting = await offer("Fitting");
  assert.ok(new Set(fitting.map((s) => dow(s.start))).size === 5, "fitting still gets Monday to Friday");
  assert.equal((await offer(undefined)).length, fitting.length);
});

test("nothing set means quote visits behave as before", async () => {
  await setQuoteDays(undefined);
  assert.equal((await offer("Free quote")).length, (await offer("Fitting")).length);
});

test("the time window limits quote visits on quote days", async () => {
  await setQuoteDays({ weekly: [5], window: { start: "13:00", end: "16:00" } });
  const quote = await offer("Measure-up");
  assert.ok(quote.length > 0 && quote.every((s) => s.start.slice(11) >= "13:00" && s.end.slice(11) <= "16:00"));
});

test("a fortnightly quote day still shows up (three-week look-ahead for quote visits)", async () => {
  const d = new Date(Date.now() + 86400_000 * 2);
  const from = d.toISOString().slice(0, 10);
  await setQuoteDays({ everyNthWeek: [{ weeks: 2, day: ((d.getUTCDay() + 7 - 1) % 7) + 1 === 6 || ((d.getUTCDay() + 6) % 7) + 1 === 7 ? 3 : ((d.getUTCDay() + 6) % 7) + 1, from }] });
  assert.ok((await offer("Free quote")).length > 0);
});

test("a location's own quote days win over the business's", async () => {
  await setQuoteDays({ weekly: [5] });
  await withTenant(A, (db) => updateLocationSettings(db, A, "admin", clifton, { quoteDays: { weekly: [2] } }));
  const here = await offer("Free quote", { locationId: clifton });
  assert.ok(here.length > 0 && here.every((s) => dow(s.start) === 2), "Clifton: Tuesdays only");
  assert.ok((await offer("Free quote")).every((s) => dow(s.start) === 5), "the business: Fridays");
});
