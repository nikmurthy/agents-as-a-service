import { many, one, withAdmin, withTenant } from "./db.js";
import { audit } from "./audit.js";

// Business refers business. Each business has a code; heyworkbot.com/?ref=CODE carries it to the sign-up form.
// The sign-up is recorded against the referring business (no email or name is shown to them, only counts).
// When the team sets the new business up with that email, the two are linked; when the team marks it as paying,
// both get extra free enquiries. How many is set by the HeyWorkBot team (Platform → Referrals); until it's set,
// the referral is recorded and the reward is given when the number is set.

export const referralLink = (code: string) => `https://heyworkbot.com/?ref=${code}`;

export async function referralEnquiries(): Promise<number | null> {
  const r = await withAdmin((db) => one<{ value: { enquiries?: number } }>(db, "select value from platform_settings where key = 'referrals'"));
  const n = r?.value?.enquiries;
  return typeof n === "number" && n > 0 ? n : null;
}

/** Called when someone joins the waitlist with a ?ref= code. Routes the sign-up to the referring business. */
export async function recordReferral(waitlistId: string, code: string, email: string) {
  const t = await withAdmin((db) => one<{ id: string }>(db, "select id from tenants where referral_code = $1 and status <> 'closed'", [code]));
  if (!t) return;
  await withTenant(t.id, async (db) => {
    // Nobody earns a reward for signing up themselves.
    if (await one(db, "select 1 from tenant_members where lower(email) = $1", [email])) return;
    const r = await one<{ id: string }>(db, "insert into referrals (tenant_id, waitlist_id) values (app_current_tenant(), $1) on conflict do nothing returning id", [waitlistId]);
    if (r) await audit(db, { tenantId: t.id, actor: "system", action: "referral.signed_up", entity: "referral", entityId: r.id });
  });
}

/** The team has set up a business for this email: link it to whoever referred them. */
export async function linkReferral(email: string, newTenantId: string) {
  const r = await withAdmin((db) => one<{ id: string; tenant_id: string }>(db,
    "select r.id, r.tenant_id from referrals r join waitlist w on w.id = r.waitlist_id where w.email = $1 and r.referred_tenant_id is null", [email.trim().toLowerCase()]));
  if (!r || r.tenant_id === newTenantId) return;
  if (await withAdmin((db) => one(db, "select 1 from referrals where referred_tenant_id = $1", [newTenantId]))) return;   // already counted once
  await withTenant(r.tenant_id, async (db) => {
    await db.query("update referrals set referred_tenant_id = $2, status = 'set_up' where id = $1", [r.id, newTenantId]);
    await audit(db, { tenantId: r.tenant_id, actor: "system", action: "referral.set_up", entity: "referral", entityId: r.id });
  });
}

/** The team marks a business as paying. If it was referred, both businesses get their extra enquiries. */
export async function markPaying(tenantId: string, adminEmail: string): Promise<{ rewarded: number | null; referrer?: string }> {
  await withAdmin((db) => db.query("update tenants set paying_since = coalesce(paying_since, now()) where id = $1", [tenantId]));
  await withTenant(tenantId, (db) => audit(db, { tenantId, actor: `admin:${adminEmail}`, action: "tenant.paying" }));
  const r = await withAdmin((db) => one<{ id: string; tenant_id: string }>(db, "select id, tenant_id from referrals where referred_tenant_id = $1", [tenantId]));
  if (!r) return { rewarded: null };
  await withTenant(r.tenant_id, (db) => db.query("update referrals set status = 'paying' where id = $1", [r.id]));
  return { rewarded: await rewardDue(adminEmail), referrer: r.tenant_id };
}

/**
 * Gives the reward to every paying referral that hasn't had one yet (both sides), at the current number.
 * Runs when a business is marked paying and when the team sets the number. Returns the number given, if any.
 */
export async function rewardDue(adminEmail: string): Promise<number | null> {
  const n = await referralEnquiries();
  if (!n) return null;
  const due = await withAdmin((db) => many<{ id: string; tenant_id: string; referred_tenant_id: string }>(db,
    "select id, tenant_id, referred_tenant_id from referrals where status = 'paying' and rewarded_at is null"));
  for (const r of due) {
    await withAdmin((db) => db.query("update tenants set bonus_enquiries = bonus_enquiries + $2 where id = any($1)", [[r.tenant_id, r.referred_tenant_id], n]));
    await withTenant(r.tenant_id, async (db) => {
      await db.query("update referrals set reward_enquiries = $2, rewarded_at = now() where id = $1", [r.id, n]);
      await audit(db, { tenantId: r.tenant_id, actor: `admin:${adminEmail}`, action: "referral.rewarded", entity: "referral", entityId: r.id, detail: { enquiries: n } });
    });
    await withTenant(r.referred_tenant_id, (db) => audit(db, { tenantId: r.referred_tenant_id, actor: `admin:${adminEmail}`, action: "referral.rewarded", detail: { enquiries: n } }));
  }
  return n;
}

/** What the owner sees: their link, counts by stage and extra enquiries earned. No names or emails. */
export async function referralSummary(tenantId: string) {
  return withTenant(tenantId, async (db) => {
    const t = await one<{ referral_code: string; bonus_enquiries: number }>(db, "select referral_code, bonus_enquiries from tenants where id = app_current_tenant()");
    const c = await one<{ signed_up: number; set_up: number; paying: number; earned: number }>(db,
      `select count(*)::int as signed_up, count(*) filter (where status in ('set_up', 'paying'))::int as set_up,
              count(*) filter (where status = 'paying')::int as paying, coalesce(sum(reward_enquiries), 0)::int as earned from referrals`);
    return { link: referralLink(t!.referral_code), enquiriesEach: await referralEnquiries(), bonusEnquiries: t!.bonus_enquiries, ...c! };
  });
}
