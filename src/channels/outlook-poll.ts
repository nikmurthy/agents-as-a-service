import { many, withAdmin, withTenantSession } from "../db.js";
import { clients } from "../integrations/index.js";
import { microsoftToken, type Connection } from "../connections.js";
import { parseOutlook } from "./parse.js";
import { ingest } from "../ingest.js";
import type { InboundMessage } from "../types.js";
import { loadTenant } from "../tenants.js";

/** Checks every connected Outlook inbox for new messages since the last check (Graph delta query). */
export async function pollAllOutlook(): Promise<number> {
  const conns = await withAdmin((db) => many<Connection>(db, "select * from channel_connections where kind = 'outlook' and status = 'active'"));
  let total = 0;
  for (const c of conns) {
    try {
      total += await pollOutlook(c);
    } catch (e: any) {
      await withAdmin((db) => db.query("update channel_connections set last_error = $2 where id = $1", [c.id, String(e?.message ?? e).slice(0, 500)]));
    }
  }
  return total;
}

async function pollOutlook(conn: Connection): Promise<number> {
  const found: InboundMessage[] = [];
  await withTenantSession(conn.tenant_id, async (db) => {
    const tenant = await loadTenant(db, conn.tenant_id);
    const token = await microsoftToken(db, conn);
    let res;
    try {
      res = await clients.microsoft.inboxDelta(token, conn.cursor?.deltaLink);
    } catch (e: any) {
      // An expired delta link: start again from now rather than import the whole inbox.
      if (conn.cursor?.deltaLink && /\b(410|syncStateNotFound|resyncRequired)\b/i.test(String(e?.message))) res = await clients.microsoft.inboxDelta(token);
      else throw e;
    }
    for (const msg of res.messages) {
      if (msg.from?.emailAddress?.address?.toLowerCase() === conn.external_id) continue; // our own mail
      const parsed = parseOutlook(msg, { checkatradeSenders: tenant.settings.checkatradeSenders ?? [] });
      if (parsed) found.push(parsed);
    }
    await db.query("update channel_connections set cursor = $2, last_error = null where id = $1", [conn.id, { deltaLink: res.deltaLink }]);
  });
  for (const f of found) await ingest(conn.tenant_id, f, conn.location_id ?? null);
  return found.length;
}
