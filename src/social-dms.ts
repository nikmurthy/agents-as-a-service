import { one, withTenant } from "./db.js";
import { encryptJson } from "./crypto.js";
import { clients } from "./integrations/index.js";
import { audit } from "./audit.js";

export class SocialConnectError extends Error {}

/**
 * Connects a business's Facebook Page for Messenger, and its linked Instagram account if wanted.
 * The Page token is checked with Meta first and stored encrypted; Meta is asked to send the Page's messages here.
 */
export async function connectFacebookPage(tenantId: string, pageId: string, pageToken: string, withInstagram: boolean, actor: string) {
  let info;
  try {
    info = await clients.metaDm.pageInfo(pageId, pageToken);
  } catch (e: any) {
    console.warn("Facebook Page check failed:", String(e?.message ?? e).slice(0, 200));
    throw new SocialConnectError("Meta doesn't know that Page ID for this token. In Meta, copy the Page ID from the Page's About → Page transparency, and make a Page access token for the same Page.");
  }
  if (withInstagram && !info.instagram) throw new SocialConnectError("That Facebook Page has no Instagram professional account linked. Link one in the Page's settings first, or connect Messenger only.");
  try {
    await clients.metaDm.subscribe(info.id, pageToken);
  } catch (e: any) {
    console.warn("Facebook Page subscribe failed:", String(e?.message ?? e).slice(0, 200));
    throw new SocialConnectError("Meta wouldn't send that Page's messages to us. Check the token has the pages_messaging and pages_manage_metadata permissions.");
  }
  return withTenant(tenantId, async (db) => {
    const secret = encryptJson({ pageToken });
    const rows: [string, string, string, Record<string, unknown>][] = [["facebook_page", info.id, info.name, {}]];
    if (withInstagram && info.instagram) rows.push(["instagram", info.instagram.id, info.instagram.username ? `@${info.instagram.username}` : `${info.name} on Instagram`, { pageId: info.id }]);
    for (const [kind, ext, label, config] of rows) {
      await db.query(
        `insert into channel_connections (tenant_id, kind, external_id, label, secret_ciphertext, config)
         values (app_current_tenant(), $1, $2, $3, $4, $5)
         on conflict (kind, external_id) do update set label = excluded.label, secret_ciphertext = excluded.secret_ciphertext, config = excluded.config, status = 'active', last_error = null`,
        [kind, ext, label, secret, config]);
    }
    await audit(db, { tenantId, actor, action: "social.connected", detail: { instagram: rows.length > 1 } });
    const page = await one<{ id: string }>(db, "select id from channel_connections where kind = 'facebook_page' and external_id = $1", [info.id]);
    return { id: page!.id, page: info.name, instagram: rows[1]?.[2] };
  });
}
