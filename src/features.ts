import { one, withAdmin } from "./db.js";
import { audit } from "./audit.js";

// New features start "testing": only test businesses see them. Once the team has tried one in a test business,
// they switch it to "everyone" in the master admin panel (New features). To add one: put it in FEATURES, and in
// the code check featuresFor(tenantId)[id] (server) or business.features[id] (apps/admin).

export const FEATURES = [
  { id: "referrals", name: "Refer a business", what: "A link owners can pass on; both get extra free enquiries when the new business starts paying." },
] as const;
export type FeatureId = typeof FEATURES[number]["id"];
export type FeatureMode = "testing" | "everyone";

export async function featureModes(): Promise<Record<FeatureId, FeatureMode>> {
  const row = await withAdmin((db) => one<{ value: Record<string, FeatureMode> }>(db, "select value from platform_settings where key = 'features'"));
  return Object.fromEntries(FEATURES.map((f) => [f.id, row?.value?.[f.id] === "everyone" ? "everyone" : "testing"])) as Record<FeatureId, FeatureMode>;
}

export async function featuresFor(tenantId: string): Promise<Record<FeatureId, boolean>> {
  const [modes, t] = await Promise.all([featureModes(), withAdmin((db) => one<{ is_test: boolean }>(db, "select is_test from tenants where id = $1", [tenantId]))]);
  return Object.fromEntries(FEATURES.map((f) => [f.id, modes[f.id] === "everyone" || !!t?.is_test])) as Record<FeatureId, boolean>;
}

export async function setFeatureMode(id: FeatureId, mode: FeatureMode, adminEmail: string) {
  await withAdmin(async (db) => {
    await db.query(
      `insert into platform_settings (key, value, updated_by) values ('features', jsonb_build_object($1::text, $2::text), $3)
       on conflict (key) do update set value = platform_settings.value || jsonb_build_object($1::text, $2::text), updated_by = $3, updated_at = now()`,
      [id, mode, `admin:${adminEmail}`]);
    await audit(db, { tenantId: null, actor: `admin:${adminEmail}`, action: "platform.feature_mode", entity: "feature", entityId: id, detail: { mode } });
  });
}
