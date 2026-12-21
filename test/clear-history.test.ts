// Clearing a demo business's history removes its customers and everything hanging off them, leaves other businesses
// alone, keeps settings and connections, and leaves one audit entry saying who cleared it.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";

const { getPool, closePool, withTenant, withAdmin, one, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { createTenant, connectWhatsApp } = await import("../src/onboarding.js");
const { clearHistory, HISTORY_START } = await import("../src/clear-history.js");
const { audit } = await import("../src/audit.js");

let A: string, B: string;
before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  A = (await createTenant({ slug: "demo-a", name: "Demo A", pack: "trades", owner: { name: "Al", email: "al@a.example" } })).id;
  B = (await createTenant({ slug: "real-b", name: "Real B", pack: "trades", owner: { name: "Bo", email: "bo@b.example" } })).id;
  await connectWhatsApp(A, "NUM_A", "tok");
});
after(closePool);

async function seed(tenantId: string) {
  await withTenant(tenantId, async (db) => {
    const ct = await one<{ id: string }>(db, "insert into contacts (tenant_id, name) values (app_current_tenant(), 'Jo') returning id");
    const cv = await one<{ id: string }>(db, "insert into conversations (tenant_id, contact_id) values (app_current_tenant(), $1) returning id", [ct!.id]);
    await db.query("insert into messages (tenant_id, conversation_id, direction, channel, body) values (app_current_tenant(), $1, 'in', 'whatsapp', 'hi')", [cv!.id]);
    await db.query("insert into drafts (tenant_id, conversation_id, reply_route, body, original_body, status) values (app_current_tenant(), $1, 'whatsapp', 'x', 'x', 'failed')", [cv!.id]);
    await db.query("insert into runs (tenant_id, use_case, status, error) values (app_current_tenant(), 'answer_enquiry', 'failed', 'boom')");
    await audit(db, { tenantId, actor: "test", action: "message.received" });
  });
}

test("clears one business's history and nothing else", async () => {
  await seed(A); await seed(B);
  const r = await clearHistory(A, "admin:test@example.com");
  assert.equal(r.contacts, 1);
  for (const t of ["contacts", "conversations", "messages", "drafts", "runs"]) {
    assert.equal((await withTenant(A, (db) => one<{ n: number }>(db, `select count(*)::int as n from ${t}`)))!.n, 0, `${t} cleared for A`);
    assert.ok((await withTenant(B, (db) => one<{ n: number }>(db, `select count(*)::int as n from ${t}`)))!.n > 0, `${t} kept for B`);
  }
  const all = await withAdmin((db) => many<{ action: string }>(db, "select action from audit_log where tenant_id = $1 order by id", [A]));
  assert.ok(all.some((x) => x.action === "message.received"), "audit log is append-only: old entries are kept");
  const shown = await withTenant(A, (db) => many<{ action: string }>(db, `select a.action from audit_log a where ${HISTORY_START} order by a.id`));
  assert.deepEqual(shown.map((x) => x.action), ["history.cleared"], "the Audit screens start from the clear");
  const shownB = await withTenant(B, (db) => many<{ action: string }>(db, `select a.action from audit_log a where ${HISTORY_START}`));
  assert.ok(shownB.some((x) => x.action === "message.received"), "other businesses' audit unaffected");
  assert.ok((await withAdmin((db) => one(db, "select 1 from channel_connections where tenant_id = $1 and kind = 'whatsapp'", [A]))), "WhatsApp connection kept");
});
