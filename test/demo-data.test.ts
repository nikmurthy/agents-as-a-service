// Demo data: realistic customers for a demo, safe on a real business (nothing is sent, real connections are left alone),
// repeatable, and fully removable.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";

const { getPool, closePool, withTenant, one, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { clients } = await import("../src/integrations/index.js");
const { createTenant, connectWhatsApp, setTenantStatus } = await import("../src/onboarding.js");
const { seedDemoData, removeDemoData } = await import("../src/demo-data.js");
const { approveDraft } = await import("../src/decisions.js");
const { getConnection } = await import("../src/connections.js");
const { taskList } = await import("../src/jobs/tasks.js");
const { runOnce, Logger } = await import("graphile-worker");
const { feed } = await import("../src/admin/feed.js");
const { fakeWhatsApp } = await import("./fakes.js");

const wa = fakeWhatsApp();
let realCalls = 0;
clients.whatsapp = { ...wa.client, sendText: async () => { realCalls++; return { id: "real" }; } };
const drain = async () => { for (let i = 0; i < 4; i++) await runOnce({ pgPool: getPool(), taskList, logger: new Logger(() => () => {}) }); };

let A: string, B: string;
before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  A = (await createTenant({ slug: "demo-me", name: "Test Business", pack: "trades", owner: { name: "Charlotte" } })).id;
  B = (await createTenant({ slug: "other", name: "Other", pack: "trades", owner: { name: "Olu" } })).id;
  await connectWhatsApp(A, "REAL_NUMBER", "real-token");
  await setTenantStatus(A, "active");
  await withTenant(A, async (db) => {
    const c = await one<{ id: string }>(db, "insert into contacts (tenant_id, name) values (app_current_tenant(), 'Real Customer') returning id");
    await db.query("insert into conversations (tenant_id, contact_id, last_inbound_at) values (app_current_tenant(), $1, now())", [c!.id]);
  });
});
after(closePool);

test("seeds customers, waiting replies, bookings and demo connections, leaving the real WhatsApp connection alone", async () => {
  const r = await seedDemoData(A);
  assert.ok(r.customers >= 40, `about 40 conversations, got ${r.customers}`);
  assert.ok(r.pending >= 8, "several replies waiting for approval");
  assert.equal(r.connections, 2, "Gmail and Calendar are shown; WhatsApp is really connected, so no demo one is added");

  const conns = await withTenant(A, (db) => many<any>(db, "select kind, status from channel_connections order by kind"));
  assert.deepEqual(conns.map((c) => `${c.kind}:${c.status}`), ["gmail:demo", "google_calendar:demo", "whatsapp:active"]);
  assert.equal((await withTenant(A, (db) => getConnection(db, "whatsapp")))!.external_id, "REAL_NUMBER", "real connection still the one used");
  assert.equal(await withTenant(A, (db) => getConnection(db, "gmail")), undefined, "a demo connection is never used");

  const waiting = await withTenant(A, (db) => many<any>(db, "select needs_attention from drafts where status = 'pending_approval' order by needs_attention"));
  assert.equal(waiting.length, r.pending);
  assert.ok(waiting.filter((d) => d.needs_attention).length >= 3, "a few complaints flagged for a closer look");
  const holds = await withTenant(A, (db) => many<any>(db, "select status, start_at from holds"));
  assert.ok(holds.length >= 10, "bookings across the coming fortnight");
  assert.ok(holds.some((h) => h.status === "held") && holds.some((h) => h.status === "confirmed"));
  assert.ok(holds.every((h) => h.start_at > new Date() && h.start_at < new Date(Date.now() + 15 * 24 * 3600e3)), "all within the coming fortnight");
  const span = await withTenant(A, (db) => one<any>(db, "select extract(epoch from now() - min(created_at))/86400 as days from conversations where contact_id in (select id from contacts where demo)"));
  assert.ok(span.days > 21 && span.days < 29, "spread over the last four weeks");
  const reports = await withTenant(A, (db) => one<any>(db, "select count(*)::int as n from cos_reports where body->>'demo' = 'true'"));
  assert.ok(reports.n >= 3);

  const items = await withTenant(A, (db) => feed(db, "Europe/London", { limit: 1000 }));
  assert.ok(items.some((i) => /(Sent the|approved WorkBot's) reply to Kit/.test(i.text)), "the trail tells the story with names");
  assert.ok(items.some((i) => /New message from Tom/.test(i.text)));
  assert.ok(!items.some((i) => /the customer/i.test(i.text)), "no line has lost its customer's name");
});

test("approving a demo reply is pretended: nothing reaches Meta or Google", async () => {
  const d = await withTenant(A, (db) => one<any>(db,
    `select d.id from drafts d join conversations c on c.id = d.conversation_id join contacts ct on ct.id = c.contact_id
     where ct.name = 'Tom Harris' and d.status = 'pending_approval'`));
  const r = await approveDraft(A, { memberId: null, audit: "admin:test@example.com" }, d.id);
  assert.equal(r.ok, true);
  await drain();
  assert.equal(realCalls, 0, "no real WhatsApp call");
  assert.equal(wa.sent.length, 0);
  const row = await withTenant(A, (db) => one<any>(db, "select d.status, o.status as ostatus, o.provider_message_id from drafts d join outbox o on o.draft_id = d.id where d.id = $1", [d.id]));
  assert.equal(row.status, "sent");
  assert.equal(row.provider_message_id, "demo");
});

test("running it again refreshes rather than doubling, and other businesses are untouched", async () => {
  const count = async (sql: string) => (await withTenant(A, (db) => one<any>(db, sql)))!.n;
  const before = { contacts: await count("select count(*)::int as n from contacts where demo"), holds: await count("select count(*)::int as n from holds"), drafts: await count("select count(*)::int as n from drafts"), reports: await count("select count(*)::int as n from cos_reports") };
  await seedDemoData(A);
  assert.equal(await count("select count(*)::int as n from contacts where demo"), before.contacts);
  assert.equal(await count("select count(*)::int as n from holds"), before.holds);
  assert.equal(await count("select count(*)::int as n from drafts"), before.drafts);
  assert.equal(await count("select count(*)::int as n from cos_reports"), before.reports);
  assert.ok(before.contacts >= 40);
  assert.equal((await withTenant(A, (db) => one<any>(db, "select count(*)::int as n from channel_connections where status = 'demo'")))!.n, 2);
  assert.equal((await withTenant(B, (db) => one<any>(db, "select count(*)::int as n from contacts")))!.n, 0);
});

test("removing it takes away the demo and keeps everything real", async () => {
  const r = await removeDemoData(A);
  assert.ok(r.customers >= 40);
  assert.equal(r.connections, 2);
  const left = await withTenant(A, (db) => many<any>(db, "select name from contacts"));
  assert.deepEqual(left.map((c) => c.name), ["Real Customer"]);
  assert.equal((await withTenant(A, (db) => one<any>(db, "select count(*)::int as n from holds")))!.n, 0);
  assert.equal((await withTenant(A, (db) => one<any>(db, "select count(*)::int as n from cos_reports")))!.n, 0);
  assert.equal((await withTenant(A, (db) => one<any>(db, "select status from channel_connections where kind = 'whatsapp'")))!.status, "active");
});
