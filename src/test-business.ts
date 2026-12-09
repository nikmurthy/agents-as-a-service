import { randomBytes } from "node:crypto";
import { one, withAdmin, withTenant } from "./db.js";
import { audit } from "./audit.js";
import { createTenant } from "./onboarding.js";

// A pretend business in the live app, for trying new screens and features before real businesses get them.
// It starts in watch mode with some made-up customers. New features ("testing" in New features) and hidden
// integrations are switched on for it. Nothing it drafts is ever sent: the outbox refuses for test businesses.

const SAMPLE = [
  { name: "Sam Test", email: "sam@example.com", msg: "Hi, my boiler's making a banging noise when the heating comes on. Could someone take a look this week?", ago: 2 },
  { name: "Priya Example", email: "priya@example.com", msg: "How much do you charge to fit an outside tap?", ago: 26 },
  { name: "Kit Pretend", email: "kit@example.com", msg: "Thanks for coming out yesterday, all working now!", ago: 50 },
];

export async function createTestBusiness(adminEmail: string, pack = "trades"): Promise<{ id: string; slug: string }> {
  const slug = `test-${randomBytes(3).toString("hex")}`;
  const { id } = await createTenant({ slug, name: "Test business", pack, owner: { name: "Test owner" }, by: `admin:${adminEmail}` });
  await withAdmin((db) => db.query("update tenants set is_test = true, status = 'watching' where id = $1", [id]));
  await withTenant(id, async (db) => {
    await db.query(`insert into tenant_use_cases (tenant_id, use_case, enabled, config) values (app_current_tenant(), 'chief_of_staff', true, '{"monthlySearches": 50}')
                    on conflict (tenant_id, use_case) do update set enabled = true`);
    for (const s of SAMPLE) {
      const c = await one<{ id: string }>(db, "insert into contacts (tenant_id, name) values (app_current_tenant(), $1) returning id", [s.name]);
      await db.query("insert into contact_identities (tenant_id, contact_id, kind, value) values (app_current_tenant(), $1, 'email', $2)", [c!.id, s.email]);
      const v = await one<{ id: string }>(db, "insert into conversations (tenant_id, contact_id, last_inbound_at, created_at) values (app_current_tenant(), $1, now() - make_interval(hours => $2), now() - make_interval(hours => $2)) returning id", [c!.id, s.ago]);
      await db.query(`insert into messages (tenant_id, conversation_id, direction, channel, body, received_at)
                      values (app_current_tenant(), $1, 'in', 'email', $2, now() - make_interval(hours => $3))`, [v!.id, s.msg, s.ago]);
    }
    await audit(db, { tenantId: id, actor: `admin:${adminEmail}`, action: "tenant.test_created" });
  });
  return { id, slug };
}

export const isTestBusiness = async (tenantId: string) =>
  !!(await withAdmin((db) => one<{ is_test: boolean }>(db, "select is_test from tenants where id = $1", [tenantId])))?.is_test;
