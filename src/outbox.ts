import { one, withTenantSession } from "./db.js";
import { clients } from "./integrations/index.js";
import { buildEmail } from "./integrations/google.js";
import { authorshipOf } from "./authorship.js";
import { dmSender, getConnection, googleToken, microsoftToken, tenantWaSender } from "./connections.js";
import { audit } from "./audit.js";
import { postReviewReply } from "./google-business.js";
import { cleanReason, explainSendError } from "./send-errors.js";
import { breakConnection } from "./connection-alerts.js";

/**
 * Sends an approved draft by its route. WhatsApp and email go automatically. Checkatrade, text and phone
 * have no sending API here, so the draft is marked "manual" and the Inbox shows the owner the wording to paste or say.
 * Failures show in the Inbox as "Couldn't send", with the reason.
 */
export async function sendOutbox(tenantId: string, draftId: string, attempt = 1, maxAttempts = 5): Promise<void> {
  await withTenantSession(tenantId, async (db) => {
    const d = await one(db,
      `select d.*, c.whatsapp_window_closes_at, c.email_thread, c.dm_window_closes_at,
              (select value from contact_identities i where i.contact_id = c.contact_id and kind = 'facebook' limit 1) as facebook,
              (select value from contact_identities i where i.contact_id = c.contact_id and kind = 'instagram' limit 1) as instagram,
              (select value from contact_identities i where i.contact_id = c.contact_id and kind = 'email' limit 1) as email,
              (select value from contact_identities i where i.contact_id = c.contact_id and kind = 'phone' limit 1) as phone,
              ct.demo as contact_demo,
              (select coalesce(m.structured->>'Job', m.subject) from messages m where m.conversation_id = c.id and m.direction = 'in'
                 and m.channel = 'checkatrade' order by m.received_at desc limit 1) as checkatrade_job
       from drafts d join conversations c on c.id = d.conversation_id join contacts ct on ct.id = c.contact_id where d.id = $1`, [draftId]);
    if (!d || d.status !== "approved") return;
    const to = d.reply_route === "email" ? d.email : d.reply_route === "facebook" ? d.facebook : d.reply_route === "instagram" ? d.instagram : d.phone;
    const ob = (await one(db, "select * from outbox where draft_id = $1", [draftId]))
      ?? (await one(db, "insert into outbox (tenant_id, draft_id, conversation_id, route, to_address, body) values (app_current_tenant(), $1, $2, $3, $4, $5) returning *",
        [draftId, d.conversation_id, d.reply_route, to ?? null, d.body]));
    if (ob.status !== "queued") return;

    const fail = async (rawReason: string) => {
      // The reason is stored without anything token-like, with a plain kind so the app can say what to do about it.
      const reason = cleanReason(rawReason);
      const problem = explainSendError(reason, d.reply_route);
      await db.query("update outbox set status = 'failed', error = $2, attempts = attempts + 1 where id = $1", [ob.id, reason]);
      await db.query("update drafts set status = 'failed' where id = $1", [draftId]);
      await audit(db, { tenantId, actor: "system", action: "reply.failed", entity: "draft", entityId: draftId, detail: { reason, kind: problem.kind } });
      // A rejected token or a restricted account means every later send fails too: mark the connection, and tell the owner once.
      if (problem.breaksConnection) await breakConnection(db, tenantId, problem.breaksConnection, problem);
    };
    const done = async (status: "sent" | "manual", providerId?: string) => {
      await db.query("update outbox set status = $2, provider_message_id = $3, sent_at = now(), attempts = attempts + 1 where id = $1", [ob.id, status, providerId ?? null]);
      await db.query("update drafts set status = $2 where id = $1", [draftId, status]);
      // Only what actually went goes in the thread. Wording for the owner to send stays on its card.
      // Who wrote it is recorded with what was sent (and in the audit trail), for full traceability.
      const who = authorshipOf(d);
      if (status === "sent") await db.query(
        `insert into messages (tenant_id, conversation_id, direction, channel, channel_message_id, body, received_at, authorship, draft_id, approved_by, edit_ratio)
         values (app_current_tenant(), $1, 'out', $2, $3, $4, now(), $5, $6, $7, $8)`,
        [d.conversation_id, d.reply_route, providerId ?? null, d.body, who.authorship, draftId, who.authorship === "auto" ? null : d.decided_by, who.editRatio]);
      await audit(db, { tenantId, actor: "system", action: `reply.${status}`, entity: "draft", entityId: draftId,
        detail: { route: d.reply_route, authorship: who.authorship, ...(who.editRatio ? { editedPct: Math.round(who.editRatio * 100) } : {}) } });
    };

    // A made-up demo customer (src/demo-data.ts): the reply is treated as sent, and nothing leaves the system.
    if (d.contact_demo) return done("sent", "demo");
    if ((await one<{ is_test: boolean }>(db, "select is_test from tenants where id = app_current_tenant()"))?.is_test) return fail("this is a test business, so nothing is sent to anyone");
    if (to && (await one(db, "select 1 from suppression where value = $1", [to]))) return fail("this person has opted out of messages");

    try {
      if (d.reply_route === "whatsapp") {
        if (!d.phone) return fail("no mobile number for this customer");
        if (!d.whatsapp_window_closes_at || new Date(d.whatsapp_window_closes_at) < new Date()) {
          // Free-form WhatsApp messages are only allowed within 24 hours of the customer's last message.
          return fail("WhatsApp only allows replies within 24 hours of the customer's last message");
        }
        const sender = await tenantWaSender(db);
        if (!sender) return fail("your WhatsApp number isn't connected");
        const r = await clients.whatsapp.sendText(sender, d.phone, d.body);
        return done("sent", r.id);
      }
      if (d.reply_route === "facebook" || d.reply_route === "instagram") {
        const app = d.reply_route === "facebook" ? "Messenger" : "Instagram";
        if (!to) return fail(`this person hasn't messaged on ${app}`);
        if (!d.dm_window_closes_at || new Date(d.dm_window_closes_at) < new Date()) return fail(`${app} only allows replies within 24 hours of the person's last message`);
        const sender = await dmSender(db, d.reply_route);
        if (!sender) return fail(`your ${d.reply_route === "facebook" ? "Facebook Page" : "Instagram account"} isn't connected`);
        const r = await clients.metaDm.send(sender, d.reply_route, to, d.body);
        return done("sent", r.id);
      }
      if (d.reply_route === "email") {
        if (!d.email) return fail("no email address for this customer");
        const thread = d.email_thread ?? {};
        // Reply from the inbox the customer wrote to (an Outlook thread has providerId); otherwise whichever is connected.
        const [first, second] = thread.providerId ? ["outlook", "gmail"] : ["gmail", "outlook"];
        const conn = (await getConnection(db, first)) ?? (await getConnection(db, second));
        if (!conn) return fail("your email isn't connected");
        // No thread yet (e.g. a Checkatrade lead): a fresh email, never a reply into Checkatrade's notification.
        const subject = thread.subject ? (/^re:/i.test(thread.subject) ? thread.subject : `Re: ${thread.subject}`)
          : d.checkatrade_job ? `Your Checkatrade request: ${String(d.checkatrade_job).replace(/^new (lead|job)[:\s-]*/i, "").slice(0, 80)}`
          : "Your enquiry";
        if (conn.kind === "outlook") {
          const token = await microsoftToken(db, conn);
          // Reply inside the customer's own Outlook thread when they emailed us; otherwise a fresh email.
          if (thread.providerId) await clients.microsoft.reply(token, thread.providerId, d.body);
          else await clients.microsoft.send(token, { to: d.email, subject, body: d.body });
          return done("sent");
        }
        const raw = buildEmail({ from: conn.external_id, to: d.email, subject, body: d.body, inReplyTo: thread.messageId });
        const r = await clients.google.gmailSend(await googleToken(db, conn), raw, thread.threadId);
        return done("sent", r.id);
      }
      if (d.reply_route === "google_review") {
        // Public: posted as the business's reply under the customer's review on Google.
        return done("sent", await postReviewReply(db, d.conversation_id, d.body));
      }
      // Checkatrade, text, phone: the Inbox shows the owner the final wording to paste, text or say.
      return done("manual");
    } catch (e: any) {
      // A rejected token or restricted account won't fix itself, so don't keep retrying it.
      if (attempt >= maxAttempts || explainSendError(String(e?.message ?? e), d.reply_route).breaksConnection) return fail(String(e?.message ?? e));
      await db.query("update outbox set attempts = attempts + 1, error = $2 where id = $1", [ob.id, cleanReason(e?.message ?? e)]);
      throw e; // retried by the queue with backoff
    }
  });
}
