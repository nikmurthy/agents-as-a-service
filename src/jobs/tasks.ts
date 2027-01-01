import type { TaskList } from "graphile-worker";
import { many, withAdmin, withTenant } from "../db.js";
import { answerEnquiry } from "../workflows/answer-enquiry.js";
import { sendOutbox } from "../outbox.js";
import { pollAllGmail } from "../channels/gmail-poll.js";
import { pollAllOutlook } from "../channels/outlook-poll.js";
import { chaseAllQuotes } from "../workflows/chase-quotes.js";
import { askAllFeedback } from "../workflows/ask-feedback.js";
import { releaseHold } from "../calendar.js";
import { audit } from "../audit.js";
import { enqueue } from "./queue.js";
import { pushLead } from "../lead-push.js";
import { useCaseCronLine } from "../use-cases.js";
import { dueCosJobs, runCosJob } from "../workflows/chief-of-staff.js";
import { BookingSystemError } from "../integrations/booking.js";
import { sendDueWelcomes } from "../web.js";

export const taskList: TaskList = {
  process_inbound: async (p: any) => answerEnquiry(p.tenantId, p.messageId, new Date(), { customer: p.customer === true }),
  send_outbox: async (p: any, helpers) => sendOutbox(p.tenantId, p.draftId, helpers.job.attempts, helpers.job.max_attempts),

  /** Add a new enquirer to the business's Jobber. A "no" from Jobber is shown in Connections, not retried. */
  push_lead: async (p: any) => {
    try {
      await withTenant(p.tenantId, (db) => pushLead(db, p.connId, p.conversationId, "system"));
    } catch (e) {
      if (!(e instanceof BookingSystemError)) throw e;   // e.g. the connection was switched off meanwhile
    }
  },

  /** Chief of staff: run one back-office job and keep its report. */
  cos_run: async (p: any) => { await runCosJob(p.tenantId, p.jobId); },

  // ---- scheduled (see crontab in worker.ts)
  /** Chief of staff: queue the jobs that are due (morning briefs at 06:00, weekly jobs on Mondays). */
  /** Website sign-ups: the welcome emails that are due (also queued straight after someone signs up). */
  welcome_emails: async () => { await sendDueWelcomes(); },
  cos_due: async () => {
    for (const j of await dueCosJobs()) await enqueue("cos_run", j, { jobKey: `cos:${j.jobId}`, maxAttempts: 1 });
  },

  poll_gmail: async () => { await pollAllGmail(); },
  poll_outlook: async () => { await pollAllOutlook(); },

  /** Draft one follow-up for each quote that has gone quiet. */
  chase_quotes: async () => { await chaseAllQuotes(); },

  /** Ask customers how it went, once their job is done. */
  ask_feedback: async () => { await askAllFeedback(); },

  /** Release held times the customer didn't pick in time. */
  expire_holds: async () => {
    const due = await withAdmin((db) => many<{ id: string; tenant_id: string }>(db, "select id, tenant_id from holds where status = 'held' and expires_at < now()"));
    for (const h of due) await withTenant(h.tenant_id, (db) => releaseHold(db, h.id, "expired"));
  },

  /** Safety net: any inbound message that never got processed (e.g. a crash between saving and queueing). */
  sweep_unprocessed: async () => {
    const stuck = await withAdmin((db) => many<{ id: string; tenant_id: string }>(db,
      `select m.id, m.tenant_id from messages m where m.direction = 'in' and m.created_at < now() - interval '3 minutes'
       and m.created_at > now() - interval '2 days' and not exists (select 1 from runs r where r.message_id = m.id) limit 100`));
    for (const m of stuck) await enqueue("process_inbound", { tenantId: m.tenant_id, messageId: m.id }, { jobKey: `inbound:${m.id}` });
  },

  /** Data retention: remove message text after each business's retention period (default 365 days). */
  retention: async () => {
    const tenants = await withAdmin((db) => many<{ id: string; days: number; sensitive: number }>(db,
      `select id, coalesce((settings->>'retentionDays')::int, 365) as days,
              least(coalesce((settings->>'sensitiveRetentionDays')::int, 90), coalesce((settings->>'retentionDays')::int, 365)) as sensitive from tenants`));
    const GONE = "[removed under retention policy]";
    for (const t of tenants) {
      await withTenant(t.id, async (db) => {
        const r = await db.query(
          "update messages set body = null, structured = null, attachments = null, subject = null where body is not null and received_at < now() - make_interval(days => $1)", [t.days]);
        const d = await db.query(
          "update drafts set body = $2, original_body = $2, agent_input = null where created_at < now() - make_interval(days => $1) and body <> $2", [t.days, GONE]);
        // Health details and anything about a child go sooner, with the replies in those conversations.
        const sr = await db.query(
          `update messages set body = null, structured = null, attachments = null, subject = null
           where body is not null and received_at < now() - make_interval(days => $1) and data_tags && array['health', 'child']`, [t.sensitive]);
        const sd = await db.query(
          `update drafts set body = $2, original_body = $2, agent_input = null where body <> $2 and created_at < now() - make_interval(days => $1)
             and conversation_id in (select conversation_id from messages where data_tags && array['health', 'child'])`, [t.sensitive, GONE]);
        // Watch-mode previews are only for building trust: kept 30 days at most (sooner if the retention period is shorter).
        await db.query("delete from observations where created_at < now() - make_interval(days => least($1::int, 30))", [t.sensitive]);
        if (r.rowCount || d.rowCount || sr.rowCount || sd.rowCount) await audit(db, { tenantId: t.id, actor: "system", action: "retention.applied",
          detail: { messages: (r.rowCount ?? 0) + (sr.rowCount ?? 0), drafts: (d.rowCount ?? 0) + (sd.rowCount ?? 0), days: t.days, sensitiveDays: t.sensitive } });
      });
    }
  },
};

/** Scheduled tasks that belong to the platform itself, not to a use case a business switches on. */
export const PLATFORM_CRON = ["poll_gmail", "poll_outlook", "expire_holds", "sweep_unprocessed", "retention", "cos_due", "welcome_emails"];

export const crontab = [
  "* * * * * poll_gmail",
  "* * * * * poll_outlook",
  "*/15 * * * * expire_holds",
  "*/5 * * * * sweep_unprocessed",
  "30 3 * * * retention",
  useCaseCronLine("chase_quotes"),
  useCaseCronLine("ask_feedback"),
  "*/15 * * * * cos_due",
  "*/5 * * * * welcome_emails",
].join("\n");
