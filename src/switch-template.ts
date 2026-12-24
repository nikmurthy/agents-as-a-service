import { existsSync } from "node:fs";
import { audit } from "./audit.js";
import { one, withAdmin, withTenant } from "./db.js";
import { packTemplate } from "./onboarding.js";

const packDir = new URL("../config/packs/", import.meta.url).pathname;

/** The sector templates that can be switched to: a pack with both its rules (.md) and its starting settings (.template.json). */
export const switchablePacks = (pack: string) => /^[a-z_]+$/.test(pack) && existsSync(`${packDir}${pack}.md`) && existsSync(`${packDir}${pack}.template.json`);

/**
 * Team only, for a demo business that has never paid: swap its sector pack (the rules the agents follow) and its
 * services and price guide for another template. People, connections, the WhatsApp number, hours, tone and the
 * rest of the settings stay. Audited with the pack names only.
 */
export async function switchTemplate(tenantId: string, pack: string, by: string): Promise<{ from: string; to: string } | "paid" | "unknown_pack" | "not_found"> {
  if (!switchablePacks(pack)) return "unknown_pack";
  const tpl = packTemplate(pack);
  const t = await withTenant(tenantId, (db) => one<{ pack: string; paying_since: string | null; settings: Record<string, unknown> }>(db, "select pack, paying_since, settings from tenants where id = app_current_tenant()"));
  if (!t) return "not_found";
  if (t.paying_since) return "paid";
  const settings: Record<string, unknown> = { ...t.settings, services: tpl.settings.services };
  if (tpl.settings.priceGuide) settings.priceGuide = tpl.settings.priceGuide; else delete settings.priceGuide;
  // The pack column is platform-owned (the business's own role can't change it), like status: a platform admin action by id.
  await withAdmin((db) => db.query("update tenants set pack = $2, settings = $3 where id = $1 and paying_since is null", [tenantId, pack, settings]));
  await withTenant(tenantId, (db) => audit(db, { tenantId, actor: by, action: "tenant.template_switched", entity: "tenant", entityId: tenantId, detail: { from: t.pack, to: pack } }));
  return { from: t.pack, to: pack };
}
