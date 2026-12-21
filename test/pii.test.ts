// Personal data: identifiers never stored, the AI sees as little as possible, replies that leak go to the owner,
// health details go sooner. Pure checks first, then real Postgres (TEST_DATABASE_URL is wiped).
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

const { maskIdentifiers, maskForModel, modelView, personalDataInReply } = await import("../src/privacy.js");
const { PERSONAL_DATA_RULES } = await import("../src/agents/runner.js");
const { tooManyRequests } = await import("../src/admin/auth.js");

test("identifiers we never keep are masked: NHS, National Insurance, card, bank, date of birth, record numbers", () => {
  const s = maskIdentifiers("My NHS number is 943 476 5919, NI AB 12 34 56 C, card 4111 1111 1111 1111, sort code 12-34-56 account 12345678, DOB 14/03/1985, hospital number RX12345.");
  assert.equal(s, "My NHS number is [NHS number], NI [National Insurance number], card [card number], [sort code] [bank account], [date of birth], [record number].");
  assert.equal(maskIdentifiers("Quote ref 1234567890 for 3 rooms"), "Quote ref 1234567890 for 3 rooms", "a number that isn't a valid NHS number is left");
  assert.equal(maskIdentifiers("Call me on 07700 900123"), "Call me on 07700 900123", "phone numbers are kept for the business");
});

test("the AI sees the postcode area only, no street address, doctor, GP practice or surname", () => {
  const s = maskForModel("Hi, I'm Kit Brown at Flat 4, 163 Fordwych Road, London NW2 3NG. Dr Patel at Henleaze Medical Centre referred me. Email kit@example.com, Mrs Brown is my mum.",
    { names: ["Kit Brown"] });
  assert.equal(s, "Hi, I'm Kit at [street address], London NW2 [rest of postcode]. [doctor] at [GP practice] referred me. Email [email address], Mrs [surname] is my mum.");
  const v = modelView({ channel: "web_form", receivedAt: "2026-12-08T10:00:00Z", fromName: "Kit Brown", text: "Hello",
    structured: { Address: "6 Northumbria Drive", Postcode: "BS9 4HP", "Date of birth": "01/01/1980", Service: "Boiler service" } });
  assert.deepEqual(v.details, { Postcode: "BS9 [rest of postcode]", Service: "Boiler service" });
  assert.equal(v.customerFirstName, "Kit");
});

test("measurements are not mistaken for addresses; real squares still are", () => {
  const v = modelView({ channel: "whatsapp", receivedAt: "2026-12-21T22:37:00Z", fromName: "Nik", text: "Quote for a kitchen floor? It's about 12 square metres, and the hall is 20 sq ft. We're at 4 Berkeley Square." });
  assert.match(v.text, /12 square metres/);
  assert.match(v.text, /20 sq ft/);
  assert.doesNotMatch(v.text, /Berkeley Square/);
});

test("a reply that leaks or asks for sensitive details is held for the owner", () => {
  assert.match(personalDataInReply("Hi Kit, see you at [street address] on Tuesday.")!, /gap where someone's personal details were hidden/);
  assert.match(personalDataInReply("Your NHS number 943 476 5919 is on file.")!, /ID, card or bank number/);
  assert.match(personalDataInReply("Could you send your GP records over WhatsApp?")!, /asks the customer for sensitive details/);
  assert.equal(personalDataInReply("Hi Kit, Tuesday at 10 works. See you then."), undefined);
});

test("every agent is told the personal data rules", () => {
  assert.match(PERSONAL_DATA_RULES, /Never guess, rebuild or invent what was hidden/);
  assert.match(PERSONAL_DATA_RULES, /Never ask anyone to send NHS or National Insurance numbers/);
});

test("a signed-in person sending requests faster than any person could is stopped", () => {
  const t0 = 1_000_000;
  for (let i = 0; i < 600; i++) assert.equal(tooManyRequests("user-x", t0 + i), false);
  assert.equal(tooManyRequests("user-x", t0 + 601), true);
  assert.equal(tooManyRequests("user-x", t0 + 6 * 60_000), false, "fine again after five minutes");
});

// ---- with the database
const { getPool, closePool, withTenant, one } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { syncAgents } = await import("../src/cli/agents-sync.js");
const { clients } = await import("../src/integrations/index.js");
const { createTenant, connectWhatsApp, setTenantStatus } = await import("../src/onboarding.js");
const { app } = await import("../src/app.js");
const { taskList } = await import("../src/jobs/tasks.js");
const { releaseQueue } = await import("../src/jobs/queue.js");
const { runOnce, Logger } = await import("graphile-worker");
const { fakeGoogle, fakeWhatsApp, waWebhook } = await import("./fakes.js");
clients.google = fakeGoogle().client;
clients.whatsapp = fakeWhatsApp().client;
const logger = new Logger(() => () => {});
const drain = async () => { for (let i = 0; i < 6; i++) await runOnce({ pgPool: getPool(), taskList, logger }); };
let P: string;

before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  await syncAgents(() => {});
  P = (await createTenant({ slug: "jo-diet", name: "Jo Dietetics", pack: "practitioner", owner: { name: "Jo", whatsapp: "07700 900061" }, settings: { signOff: "Jo" } })).id;
  await connectWhatsApp(P, "P_WA", "p-token");
  await setTenantStatus(P, "active");
});
after(async () => { await releaseQueue(); await closePool(); });

test("identifiers are masked before a message is stored, and the trail says so without saying what", async () => {
  const raw = JSON.stringify(waWebhook("P_WA", "+447700900701", { type: "text", text: { body: "Hi, my GP referred me for IBS. NHS number 943 476 5919, DOB 14/03/1985." } }, "Ann Lee"));
  const sig = "sha256=" + createHmac("sha256", process.env.WA_APP_SECRET!).update(raw).digest("hex");
  await app.request("/webhooks/whatsapp", { method: "POST", body: raw, headers: { "content-type": "application/json", "x-hub-signature-256": sig } });
  await drain();
  const m = await withTenant(P, (db) => one<any>(db, "select body, data_tags from messages where direction = 'in'"));
  assert.equal(m.body, "Hi, my GP referred me for IBS. NHS number [NHS number], [date of birth].");
  assert.ok(m.data_tags.includes("health"));
  const a = await withTenant(P, (db) => one<any>(db, "select detail from audit_log where action = 'message.received'"));
  assert.equal(a.detail.identifiersRemoved, true);
  assert.ok(!JSON.stringify(a.detail).includes("943"));
});

test("health details are deleted sooner than other messages", async () => {
  await withTenant(P, async (db) => {
    await db.query("update messages set received_at = now() - interval '100 days' where direction = 'in'");
    const c = await one<{ conversation_id: string }>(db, "select conversation_id from messages limit 1");
    await db.query(`insert into messages (tenant_id, conversation_id, direction, channel, channel_message_id, body, data_tags, received_at)
                    values (app_current_tenant(), $1, 'in', 'whatsapp', 'plain-1', 'A plain old message', '{personal}', now() - interval '100 days')`, [c!.conversation_id]);
  });
  await taskList.retention!({}, {} as any);
  const rows = await withTenant(P, (db) => db.query("select channel_message_id, body from messages where direction = 'in' order by channel_message_id"));
  const byId = Object.fromEntries(rows.rows.map((r: any) => [r.channel_message_id, r.body]));
  assert.equal(byId["plain-1"], "A plain old message", "kept: under the 180-day practitioner retention");
  assert.equal(Object.entries(byId).find(([k]) => k !== "plain-1")![1], null, "health message gone after 90 days");
});
