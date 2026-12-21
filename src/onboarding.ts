import { readFileSync, existsSync } from "node:fs";
import { one, withAdmin, withTenant } from "./db.js";
import { encryptJson, randomToken } from "./crypto.js";
import { normalisePhone } from "./channels/parse.js";
import { audit } from "./audit.js";
import { env } from "./env.js";
import { clients } from "./integrations/index.js";
import { googleConnectLink } from "./google-link.js";
import { linkReferral } from "./referrals.js";
import type { TenantSettings } from "./types.js";

const packDir = new URL("../config/packs/", import.meta.url).pathname;

export function packTemplate(pack: string): { settings: TenantSettings; useCases: string[] } {
  const f = `${packDir}${pack}.template.json`;
  if (!existsSync(f)) throw new Error(`No template for pack "${pack}" (expected config/packs/${pack}.template.json)`);
  return JSON.parse(readFileSync(f, "utf8"));
}

export interface NewTenant {
  slug: string; name: string; pack: string;
  owner: { name: string; email?: string; whatsapp?: string };
  useCases?: string[];
  settings?: Partial<TenantSettings>;
  by?: string;                         // audit actor, default "admin"
}

/** Creates a business from its sector template, with its owner. Returns the next-step links.
 *  It starts in Watch only: WorkBot reads enquiries and shows what it would have done, and nothing is written for sending or sent.
 *  That is the safe default, so nobody has to choose a mode; the team (or the owner) switches it On when set-up is done. */
export async function createTenant(t: NewTenant) {
  const tpl = packTemplate(t.pack);
  const settings = { ...tpl.settings, ...t.settings };
  const phone = t.owner.whatsapp ? normalisePhone(t.owner.whatsapp) : undefined;
  const tenant = await withAdmin(async (db) => {
    const row = await one<{ id: string }>(db, "insert into tenants (slug, name, pack, settings, status) values ($1, $2, $3, $4, 'watching') returning id", [t.slug, t.name, t.pack, settings]);
    await audit(db, { tenantId: row!.id, actor: t.by ?? "admin", action: "tenant.created", detail: { pack: t.pack } });
    return row!;
  });
  await withTenant(tenant.id, async (db) => {
    await db.query("insert into tenant_members (tenant_id, name, role, email, whatsapp_phone) values (app_current_tenant(), $1, 'owner', $2, $3)",
      [t.owner.name, t.owner.email ?? null, phone ?? null]);
    for (const u of t.useCases ?? tpl.useCases) {
      await db.query("insert into tenant_use_cases (tenant_id, use_case) values (app_current_tenant(), $1)", [u]);
    }
  });
  if (t.owner.email) await linkReferral(t.owner.email, tenant.id);   // set up from a referred sign-up
  return { id: tenant.id, googleLink: googleConnectLink(tenant.id) };
}

export async function tenantBySlug(slug: string) {
  const t = await withAdmin((db) => one<{ id: string; name: string; status: string }>(db, "select id, name, status from tenants where slug = $1", [slug]));
  if (!t) throw new Error(`No business with slug "${slug}"`);
  return t;
}

/** Until Meta Embedded Signup is set up: store the business's WhatsApp phone number id and token by hand. */
export async function connectWhatsApp(tenantId: string, phoneNumberId: string, accessToken: string, by = "admin", label?: string): Promise<{ tokenWarning?: string }> {
  // A temporary test token stops working after a day or so and replies silently stop sending. Warn, but still save it (the owner may be testing).
  const info = await clients.whatsapp.inspectToken(accessToken).catch(() => ({ known: false, valid: true, expiresAt: null as Date | null }));
  const expires = info.expiresAt;
  const tokenWarning = expires
    ? `This token expires on ${expires.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" })}. Replies will stop sending then. Use a system-user token that doesn't expire.`
    : undefined;
  await withTenant(tenantId, async (db) => {
    await db.query(
      `insert into channel_connections (tenant_id, kind, external_id, secret_ciphertext, label) values (app_current_tenant(), 'whatsapp', $1, $2, $3)
       on conflict (kind, external_id) do update set secret_ciphertext = excluded.secret_ciphertext, label = coalesce(excluded.label, channel_connections.label), status = 'active'`,
      [phoneNumberId, encryptJson({ accessToken }), label ?? null]);
    await audit(db, { tenantId, actor: by, action: "whatsapp.connected", detail: { token_expires: expires !== null } });
  });
  return tokenWarning ? { tokenWarning } : {};
}

export const HOOK_PATH = { web_form: "forms", checkatrade_webhook: "checkatrade", sms_relay: "sms" } as const;
export type HookKind = keyof typeof HOOK_PATH;

export async function addWebhook(tenantId: string, kind: HookKind, label?: string, by = "admin") {
  const token = randomToken();
  await withTenant(tenantId, async (db) => {
    await db.query("insert into channel_connections (tenant_id, kind, external_id, label) values (app_current_tenant(), $1, $2, $3)", [kind, token, label ?? null]);
    await audit(db, { tenantId, actor: by, action: `${kind}.added` });
  });
  return `${env.publicBaseUrl}/webhooks/${HOOK_PATH[kind]}/${token}`;
}

export async function setTenantStatus(tenantId: string, status: "watching" | "active" | "paused") {
  await withAdmin((db) => db.query("update tenants set status = $2 where id = $1", [tenantId, status]));
}
