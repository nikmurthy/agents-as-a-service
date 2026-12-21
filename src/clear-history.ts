import { audit } from "./audit.js";
import { withTenant } from "./db.js";

/**
 * Wipes one business's customer history so it can be demoed from a clean start: contacts (and with them their
 * conversations, messages, replies and observations), held times, the outbox and runs. Settings, people and
 * connections stay. The audit log is append-only, so it's kept: a "history.cleared" entry is added, and the Audit
 * screens start from it (HISTORY_START), so the business looks fresh while the record stays complete.
 */
export async function clearHistory(tenantId: string, by: string): Promise<{ contacts: number }> {
  const counts = await withTenant(tenantId, async (db) => {
    await db.query("delete from holds");
    await db.query("delete from outbox");
    await db.query("delete from runs");
    const r = await db.query("delete from contacts");
    return { contacts: r.rowCount ?? 0 };
  });
  await withTenant(tenantId, (db) => audit(db, { tenantId, actor: by, action: "history.cleared", detail: counts }));
  return counts;
}

/** SQL condition for audit_log rows (alias a) to show: only those from the latest "history.cleared" on. */
export const HISTORY_START = "a.id >= coalesce((select max(h.id) from audit_log h where h.action = 'history.cleared'), 0)";
