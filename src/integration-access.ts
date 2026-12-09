import { many, one, withAdmin } from "./db.js";
import { audit } from "./audit.js";

// Which integrations businesses can see, set by platform admins in the master admin panel (Integrations).
// Hidden: the card isn't shown and a business can't connect it. Businesses already connected keep working,
// so hiding never breaks a booking halfway through; switch those off in the business's Connections if needed.
// Platform admins can still see and connect a hidden integration for a business, e.g. to try it out.

export const INTEGRATIONS = [
  { id: "outlook", name: "Outlook (Microsoft 365)", group: "Email and calendar", for: "anyone who uses Outlook instead of Gmail" },
  { id: "facebook", name: "Facebook Messenger", group: "Social messages", for: "businesses customers message on their Facebook Page" },
  { id: "instagram", name: "Instagram messages", group: "Social messages", for: "businesses customers message on Instagram" },
  { id: "cliniko", name: "Cliniko", group: "Booking systems", for: "practitioners" },
  { id: "halaxy", name: "Halaxy", group: "Booking systems", for: "practitioners" },
  { id: "calendly", name: "Calendly", group: "Booking systems", for: "anyone who books calls or appointments" },
  { id: "jobber", name: "Jobber", group: "Job and candidate systems", for: "trades" },
  { id: "workable", name: "Workable", group: "Job and candidate systems", for: "recruitment" },
  { id: "google_business", name: "Google Business Profile", group: "Reviews", for: "replying to Google reviews" },
  { id: "xero", name: "Xero", group: "Accounting", for: "payment reminders and a weekly money summary" },
  { id: "freeagent", name: "FreeAgent", group: "Accounting", for: "payment reminders and a weekly money summary" },
  { id: "quickbooks", name: "QuickBooks", group: "Accounting", for: "payment reminders and a weekly money summary" },
] as const;
export type IntegrationId = typeof INTEGRATIONS[number]["id"];
export const INTEGRATION_IDS = INTEGRATIONS.map((i) => i.id) as IntegrationId[];

export type Visibility = { mode: "hidden" | "chosen" | "everyone"; businesses: string[] };
export type VisibilityMap = Record<IntegrationId, Visibility>;

/** New integrations start hidden: none has been tried against a real account yet. */
const DEFAULT: Visibility = { mode: "hidden", businesses: [] };

export async function integrationVisibility(): Promise<VisibilityMap> {
  const row = await withAdmin((db) => one<{ value: Partial<VisibilityMap> }>(db, "select value from platform_settings where key = 'integrations'"));
  return Object.fromEntries(INTEGRATION_IDS.map((id) => [id, { ...DEFAULT, ...(row?.value?.[id] ?? {}) }])) as VisibilityMap;
}

export const shownTo = (v: Visibility, tenantId: string) => v.mode === "everyone" || (v.mode === "chosen" && v.businesses.includes(tenantId));

/** What this business can see: true = the integration's card is shown and it can be connected. */
export async function integrationsFor(tenantId: string): Promise<Record<IntegrationId, boolean>> {
  const v = await integrationVisibility();
  // Test businesses see everything, so new integrations can be tried there before anyone else gets them.
  const test = await withAdmin((db) => one<{ is_test: boolean }>(db, "select is_test from tenants where id = $1", [tenantId]));
  return Object.fromEntries(INTEGRATION_IDS.map((id) => [id, !!test?.is_test || shownTo(v[id], tenantId)])) as Record<IntegrationId, boolean>;
}

export async function setIntegrationVisibility(id: IntegrationId, vis: Visibility, adminEmail: string): Promise<void> {
  await withAdmin(async (db) => {
    const known = new Set((await many<{ id: string }>(db, "select id from tenants where id = any($1)", [vis.businesses])).map((r) => r.id));
    const clean: Visibility = { mode: vis.mode, businesses: vis.mode === "chosen" ? vis.businesses.filter((b) => known.has(b)) : [] };
    await db.query(
      `insert into platform_settings (key, value, updated_by) values ('integrations', jsonb_build_object($1::text, $2::jsonb), $3)
       on conflict (key) do update set value = platform_settings.value || jsonb_build_object($1::text, $2::jsonb), updated_by = $3, updated_at = now()`,
      [id, JSON.stringify(clean), `admin:${adminEmail}`]);
    await audit(db, { tenantId: null, actor: `admin:${adminEmail}`, action: "platform.integration_visibility", entity: "integration", entityId: id,
      detail: { mode: clean.mode, businesses: clean.businesses.length } });
  });
}

/** For the master admin panel: each integration, who sees it, and how many businesses are connected. */
export async function integrationsOverview() {
  const v = await integrationVisibility();
  const counts = await withAdmin((db) => many<{ kind: string; n: number; problems: number }>(db,
    `select kind, count(*) filter (where status = 'active')::int as n, count(*) filter (where status = 'error' or (status = 'active' and last_error is not null))::int as problems
     from channel_connections where kind = any($1) group by kind`, [INTEGRATION_IDS]));
  return INTEGRATIONS.map((i) => ({ ...i, ...v[i.id], connected: counts.find((c) => c.kind === i.id)?.n ?? 0, problems: counts.find((c) => c.kind === i.id)?.problems ?? 0 }));
}
