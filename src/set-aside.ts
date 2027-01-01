import { audit } from "./audit.js";
import { many, one, withTenant } from "./db.js";
import { enqueue } from "./jobs/queue.js";

// A message WorkBot set aside as spam or a personal chat (run outcome 'ignored') can be removed by the owner, or marked
// as a customer after all. Both are owner decisions; neither sends anything to the person who wrote.

/** The messages of a conversation whose latest run set them aside. */
async function setAsideMessageIds(db: import("./db.js").Db, conversationId: string): Promise<string[]> {
  const rows = await many<{ id: string }>(db,
    `select m.id from messages m
     where m.conversation_id = $1 and m.direction = 'in'
       and (select r.outcome from runs r where r.message_id = m.id order by r.created_at desc, r.id desc limit 1) = 'ignored'`, [conversationId]);
  return rows.map((r) => r.id);
}

export async function isSetAside(db: import("./db.js").Db, conversationId: string): Promise<boolean> {
  return (await setAsideMessageIds(db, conversationId)).length > 0;
}

/**
 * Removes a set-aside conversation: its messages, drafts, runs and the conversation itself, and the contact too when
 * it has no other conversation. Refuses anything that was not set aside, or that has a reply already sent or waiting.
 * The audit entry has ids only, never message text.
 */
export async function removeSetAside(tenantId: string, conversationId: string, actor: string): Promise<"removed" | "not_found" | "not_set_aside"> {
  return withTenant(tenantId, async (db) => {
    const c = await one<{ contact_id: string }>(db, "select contact_id from conversations where id = $1 for update", [conversationId]);
    if (!c) return "not_found";
    if (!(await isSetAside(db, conversationId))) return "not_set_aside";
    // Only conversations where nothing but set-aside inbound messages exist: never delete a real customer thread.
    const other = await one(db, "select 1 from messages m where m.conversation_id = $1 and (m.direction <> 'in' or m.id <> all ($2::uuid[])) limit 1", [conversationId, await setAsideMessageIds(db, conversationId)]);
    if (other) return "not_set_aside";
    await db.query("delete from runs where message_id in (select id from messages where conversation_id = $1)", [conversationId]);
    await db.query("delete from drafts where conversation_id = $1", [conversationId]);
    await db.query("delete from conversations where id = $1", [conversationId]); // messages go with it
    const left = await one(db, "select 1 from conversations where contact_id = $1 limit 1", [c.contact_id]);
    if (!left) await db.query("delete from contacts where id = $1", [c.contact_id]);
    await audit(db, { tenantId, actor, action: "message.removed", entity: "conversation", entityId: conversationId, detail: { contactRemoved: !left } });
    return "removed";
  });
}

/**
 * "It's a customer": run the enquiry again with the set-aside decision overruled, so a reply is drafted for the
 * owner to approve like any other. The earlier run stays as the record.
 */
export async function markSetAsideAsCustomer(tenantId: string, conversationId: string, actor: string): Promise<"queued" | "not_found" | "not_set_aside"> {
  const ids = await withTenant(tenantId, async (db) => {
    if (!(await one(db, "select 1 from conversations where id = $1", [conversationId]))) return undefined;
    const msgs = await setAsideMessageIds(db, conversationId);
    if (msgs.length) await audit(db, { tenantId, actor, action: "message.marked_customer", entity: "conversation", entityId: conversationId });
    return msgs;
  });
  if (!ids) return "not_found";
  if (!ids.length) return "not_set_aside";
  for (const messageId of ids) await enqueue("process_inbound", { tenantId, messageId, customer: true }, { jobKey: `inbound:${messageId}:customer` });
  return "queued";
}
