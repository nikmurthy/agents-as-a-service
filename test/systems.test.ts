// Other platforms: a booking system (Cliniko / Halaxy / Calendly) gives the free times and takes the booking;
// Jobber and Workable get new people added once. All against a real Postgres, with every outside system faked.
// Set TEST_DATABASE_URL to a throwaway database: it is wiped at the start.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";
process.env.WA_APP_SECRET = "test-app-secret";
process.env.WA_VERIFY_TOKEN = "verify-me";
process.env.GOOGLE_CLIENT_ID = "gid";
process.env.GOOGLE_CLIENT_SECRET = "gsecret";
process.env.JOBBER_CLIENT_ID = "jid";
process.env.JOBBER_CLIENT_SECRET = "jsecret";
process.env.PUBLIC_BASE_URL = "https://platform.example";

const { getPool, closePool, withTenant, one, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { syncAgents } = await import("../src/cli/agents-sync.js");
const { clients } = await import("../src/integrations/index.js");
const { createTenant, connectWhatsApp, setTenantStatus } = await import("../src/onboarding.js");
const { app } = await import("../src/app.js");
const { taskList } = await import("../src/jobs/tasks.js");
const { releaseQueue } = await import("../src/jobs/queue.js");
const { formatLocal } = await import("../src/time.js");
const { approveDraft } = await import("../src/decisions.js");
const { releaseHold, availability } = await import("../src/calendar.js");
const { connectBookingSystem } = await import("../src/booking-systems.js");
const { connectWorkable, jobberConnectLink, pushLead } = await import("../src/lead-push.js");
const { loadTenant } = await import("../src/tenants.js");
const { runOnce, Logger } = await import("graphile-worker");
const { fakeGoogle, fakeWhatsApp, waWebhook, fakeBookingSystem, fakeJobber, fakeWorkable } = await import("./fakes.js");

const google = fakeGoogle();
const wa = fakeWhatsApp();
const cliniko = fakeBookingSystem("Cliniko");
const jobber = fakeJobber();
const workable = fakeWorkable();
clients.google = google.client;
clients.whatsapp = wa.client;
clients.booking.cliniko = cliniko.client;
clients.jobber = jobber.client;
clients.workable = workable.client;

const jobErrors: string[] = [];
const logger = new Logger(() => (level, message) => { if (level === "error") jobErrors.push(message); });
async function drain() {
  for (let i = 0; i < 6; i++) await runOnce({ pgPool: getPool(), taskList, logger });
  assert.deepEqual(jobErrors, [], "jobs should not fail");
}
async function postWhatsApp(body: unknown) {
  const raw = JSON.stringify(body);
  const sig = "sha256=" + createHmac("sha256", process.env.WA_APP_SECRET!).update(raw).digest("hex");
  return app.request("/webhooks/whatsapp", { method: "POST", body: raw, headers: { "content-type": "application/json", "x-hub-signature-256": sig } });
}
const owner = { memberId: null, audit: "member:owner" };
const waiting = (t: string) => withTenant(t, (db) => one<any>(db, "select * from drafts where status = 'pending_approval' order by created_at desc limit 1"));
const say = (number: string, from: string, text: string, name = "Jo Smith") => postWhatsApp(waWebhook(number, from, { type: "text", text: { body: text } }, name));
const weekdayOf = (d: Date) => formatLocal(d.toLocaleString("sv-SE", { timeZone: "Europe/London" }).replace(" ", "T").slice(0, 16)).split(" ")[0];

let P: string; // a practitioner on Cliniko, no Google
let T: string; // a plumber on Jobber
let R: string; // a recruiter on Workable

before(async () => {
  const pool = getPool();
  await pool.query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  await syncAgents(() => {});
  P = (await createTenant({ slug: "jo-physio", name: "Jo Physio", pack: "practitioner", owner: { name: "Jo", whatsapp: "07700 900011" }, settings: { signOff: "Jo" } })).id;
  T = (await createTenant({ slug: "olu-plumbing", name: "Olu Plumbing", pack: "trades", owner: { name: "Olu", whatsapp: "07700 900012" } })).id;
  R = (await createTenant({ slug: "rae-recruit", name: "Rae Recruitment", pack: "trades", owner: { name: "Rae", whatsapp: "07700 900013" } })).id;
  await connectWhatsApp(P, "P_WA", "p-token");
  await connectWhatsApp(T, "T_WA", "t-token");
  await connectWhatsApp(R, "R_WA", "r-token");
  for (const t of [P, T, R]) await setTenantStatus(t, "active");
});

after(async () => { await releaseQueue(); await closePool(); });

test("Cliniko: a wrong key is refused before anything is saved; the right one is stored encrypted", async () => {
  await assert.rejects(connectBookingSystem(P, "cliniko", { apiKey: "bad-uk2" }, {}, "member:owner"), /didn't accept the key/);
  assert.equal((await withTenant(P, (db) => many(db, "select 1 from channel_connections where kind = 'cliniko'"))).length, 0);

  const r = await connectBookingSystem(P, "cliniko", { apiKey: "secret-key-uk2" }, {}, "member:owner");
  assert.equal(r.types, 2);
  const conn = await withTenant(P, (db) => one(db, "select label, secret_ciphertext, config from channel_connections where kind = 'cliniko'"));
  assert.equal(conn.label, "Cliniko – Dr Jo Smith");
  assert.ok(!String(conn.secret_ciphertext).includes("secret-key"), "the API key is encrypted");
  assert.ok(!JSON.stringify(conn.config).includes("secret-key"), "and not in the plain settings");
  const a = await withTenant(P, (db) => one(db, "select detail from audit_log where action = 'booking_system.connected'"));
  assert.ok(!JSON.stringify(a.detail).includes("secret-key"), "never in the audit trail");
});

test("free times come from Cliniko (no Google needed); holds are kept here, not in a calendar", async () => {
  const tenant = await withTenant(P, (db) => loadTenant(db, P));
  const slots = await withTenant(P, (db) => availability(db, tenant, new Date(), { durationMinutes: 60 }));
  assert.ok(slots.length > 0);
  assert.ok(cliniko.calls.includes("times:t60"), "the 60-minute appointment type");
  assert.ok(slots.every((s) => /T(09|1\d):00$/.test(s.start)), "on Cliniko's times");
  assert.deepEqual(await withTenant(P, (db) => availability(db, tenant, new Date(), { durationMinutes: 45 })), [], "no type of that length: no times");
  assert.ok((await withTenant(P, (db) => availability(db, tenant, new Date(), { durationMinutes: 45, service: "follow-up" }))).length > 0, "but the service name picks one");

  await say("P_WA", "+447700900601", "Hi, I'd like to book an initial consultation please");
  await drain();
  const holds = await withTenant(P, (db) => many(db, "select * from holds where status = 'held' order by start_at"));
  assert.equal(holds.length, 3);
  assert.ok(holds.every((h) => h.booking_connection_id && h.external_type_id === "t60" && !h.calendar_connection_id));
  assert.equal(google.liveEvents().length, 0, "nothing in Google");
  assert.equal(cliniko.booked.length, 0, "nothing booked until the customer picks");
  await approveDraft(P, owner, (await waiting(P)).id);
  await drain();
});

test("the customer picks a time -> booked in Cliniko with their details -> cancelling here cancels there", async () => {
  const offered = await withTenant(P, (db) => many(db, "select id, start_at from holds where status = 'held' order by start_at"));
  const pick = offered[1];
  await say("P_WA", "+447700900601", `${weekdayOf(new Date(pick.start_at))} works for me, thanks`);
  await drain();

  assert.equal(cliniko.booked.length, 1);
  const b = cliniko.booked[0];
  assert.equal(b.start, new Date(pick.start_at).toISOString());
  assert.equal(b.typeId, "t60");
  assert.deepEqual(b.person, { firstName: "Jo", lastName: "Smith", email: undefined, phone: "+447700900601" });
  const hold = await withTenant(P, (db) => one(db, "select status, external_booking_id from holds where id = $1", [pick.id]));
  assert.deepEqual(hold, { status: "confirmed", external_booking_id: b.id });
  assert.equal((await withTenant(P, (db) => many(db, "select 1 from holds where status = 'released'"))).length, 2, "the other times are let go");
  assert.match((await waiting(P)).body, /booked in/);
  assert.ok(await withTenant(P, (db) => one(db, "select 1 from audit_log where action = 'booking.made_in_system' and detail->>'system' = 'cliniko'")));

  await withTenant(P, (db) => releaseHold(db, pick.id, "cancelled"));
  assert.equal(cliniko.booked[0].cancelled, true);
  assert.ok(await withTenant(P, (db) => one(db, "select 1 from audit_log where action = 'booking.cancelled_in_system'")));
});

test("if Cliniko says no, the time stays held and the reply waits for the owner with the reason", async () => {
  await say("P_WA", "+447700900602", "Hello, can I book an initial consultation?", "Sam Lee");
  await drain();
  const offered = await withTenant(P, (db) => many(db,
    "select h.id, h.start_at from holds h join conversations c on c.id = h.conversation_id join contact_identities i on i.contact_id = c.contact_id where i.value = '+447700900602' and h.status = 'held' order by h.start_at"));
  assert.equal(offered.length, 3);
  await approveDraft(P, owner, (await waiting(P)).id);
  await drain();

  cliniko.state.failNext = true;
  await say("P_WA", "+447700900602", `${weekdayOf(new Date(offered[0].start_at))} please`, "Sam Lee");
  await drain();
  const d = await waiting(P);
  assert.equal(d.needs_attention, true);
  assert.match(d.attention_reason, /couldn't be made.*just been taken/);
  assert.match(d.body, /be in touch shortly to arrange/, "the reply doesn't promise a booking");
  assert.equal(cliniko.booked.length, 1, "no new booking");
  const still = await withTenant(P, (db) => many(db, "select status from holds where id = any($1)", [offered.map((o) => o.id)]));
  assert.ok(still.every((h) => h.status === "held"), "nothing confirmed or let go");
});

test("Jobber: the owner signs in once; each new enquiry becomes a client and a request, once", async () => {
  const start = await app.request(jobberConnectLink(T).replace("https://platform.example", ""));
  assert.equal(start.status, 302);
  const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
  const cb = await app.request(`/oauth/jobber/callback?code=abc&state=${encodeURIComponent(state)}`);
  assert.equal(cb.status, 200);
  const conn = await withTenant(T, (db) => one(db, "select id, label, secret_ciphertext from channel_connections where kind = 'jobber'"));
  assert.equal(conn.label, "Olu's Plumbing");
  assert.ok(!String(conn.secret_ciphertext).includes("jb-refresh"), "tokens are encrypted");
  assert.equal((await app.request(`/oauth/jobber/callback?code=abc&state=${encodeURIComponent(state.slice(0, -2) + "xx")}`)).status, 400, "a forged link is refused");

  await say("T_WA", "+447700900701", "Hi, my boiler is making a noise, can you come and look?", "Kit Brown");
  await drain();
  assert.deepEqual(jobber.clientsMade, [{ firstName: "Kit", lastName: "Brown", email: undefined, phone: "+447700900701" }]);
  assert.deepEqual(jobber.requests, [{ clientId: "client-1", title: "New enquiry from HeyWorkBot" }]);

  await say("T_WA", "+447700900701", "Any time Tuesday is fine", "Kit Brown");
  await drain();
  assert.equal(jobber.requests.length, 1, "a follow-up in the same conversation isn't added again");
  const conv = await withTenant(T, (db) => one<{ conversation_id: string }>(db, "select conversation_id from drafts order by created_at limit 1"));
  assert.deepEqual(await withTenant(T, (db) => pushLead(db, conn.id, conv!.conversation_id, "member:owner")), { added: false, system: "Jobber" });

  await withTenant(T, (db) => db.query("update channel_connections set config = config || '{\"auto\": false}' where id = $1", [conn.id]));
  await say("T_WA", "+447700900702", "Can you quote for a new bathroom?", "Ali Khan");
  await drain();
  assert.equal(jobber.requests.length, 1, "with automatic adding off, nothing goes to Jobber");
  assert.ok(await withTenant(T, (db) => one(db, "select 1 from audit_log where action = 'lead.pushed' and detail->>'system' = 'jobber'")));
});

test("Workable: the owner picks a job; a person is added as a candidate when the owner says, once, and needs an email", async () => {
  await assert.rejects(connectWorkable(R, { subdomain: "rae", token: "bad-token-xx" }, undefined, "member:owner"), /didn't accept/);
  await assert.rejects(connectWorkable(R, { subdomain: "rae", token: "good-token-xx" }, undefined, "member:owner"), /Choose the job.*Care assistant \(CARE1\)/);
  const w = await connectWorkable(R, { subdomain: "rae", token: "good-token-xx" }, "CARE1", "member:owner");
  assert.equal(w.job, "Care assistant");

  await say("R_WA", "+447700900801", "Hi, I saw your care assistant job, is it still open?", "Max Ray");
  await drain();
  assert.equal(workable.candidates.length, 0, "never added automatically");
  const conv = (await withTenant(R, (db) => one<{ conversation_id: string }>(db, "select conversation_id from drafts order by created_at desc limit 1")))!.conversation_id;

  const r1 = await withTenant(R, (db) => pushLead(db, w.id, conv, "member:owner"));
  assert.match(r1.problem!, /needs an email/);
  assert.match((await withTenant(R, (db) => one(db, "select last_error from channel_connections where id = $1", [w.id]))).last_error, /needs an email/);
  assert.ok(await withTenant(R, (db) => one(db, "select 1 from audit_log where action = 'lead.push_failed'")), "the failure is kept in the trail");

  await withTenant(R, (db) => db.query(
    "insert into contact_identities (tenant_id, contact_id, kind, value) select tenant_id, contact_id, 'email', 'max@example.com' from conversations where id = $1", [conv]));
  assert.deepEqual(await withTenant(R, (db) => pushLead(db, w.id, conv, "member:owner")), { added: true, system: "Workable" });
  assert.deepEqual(workable.candidates, [{ shortcode: "CARE1", person: { firstName: "Max", lastName: "Ray", email: "max@example.com", phone: "+447700900801" } }]);
  assert.equal((await withTenant(R, (db) => pushLead(db, w.id, conv, "member:owner"))).added, false, "not twice");
});

test("one business can't see or use another's booking system, job system or records", async () => {
  assert.deepEqual(await withTenant(T, (db) => many(db, "select kind from channel_connections where kind in ('cliniko', 'workable')")), []);
  assert.deepEqual(await withTenant(P, (db) => many(db, "select * from external_records")), [], "P has none, and can't see T's or R's");
  assert.ok((await withTenant(T, (db) => many(db, "select * from external_records"))).length > 0);
  const rConn = (await withTenant(R, (db) => one<{ id: string }>(db, "select id from channel_connections where kind = 'workable'")))!.id;
  const tConv = (await withTenant(T, (db) => one<{ conversation_id: string }>(db, "select conversation_id from drafts limit 1")))!.conversation_id;
  await assert.rejects(withTenant(T, (db) => pushLead(db, rConn, tConv, "member:owner")), /isn't active/, "T can't use R's Workable");
  await assert.rejects(
    withTenant(P, (db) => db.query("insert into external_records (tenant_id, connection_id, entity, entity_id, external_id) values ($1, $2, 'contact', gen_random_uuid(), 'x')", [T, rConn])),
    /row-level security/);
  const tenant = await withTenant(T, (db) => loadTenant(db, T));
  assert.deepEqual(await withTenant(T, (db) => availability(db, tenant, new Date(), { durationMinutes: 60 })), [], "P's Cliniko gives T no times");
});
