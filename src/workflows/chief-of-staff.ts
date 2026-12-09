import type { Db } from "../db.js";
import { many, one, withAdmin, withTenant, withTenantSession } from "../db.js";
import type { RunEvent, Tenant } from "../types.js";
import { loadTenant, useCaseEnabled } from "../tenants.js";
import { loadAgents } from "../agents/registry.js";
import { runAgent } from "../agents/runner.js";
import type { ToolContext } from "../agents/tools.js";
import { audit } from "../audit.js";
import { goalsWithProgress } from "../goals.js";
import { addDaysLocal, isoWeekday, localToUtc, utcToLocal } from "../time.js";

/**
 * Chief of staff: back-office jobs the owner sets up once, which run overnight (or when asked) and report back.
 * Owners see it as "Your team": an office manager (morning update), a marketing assistant (competitors, reviews,
 * marketing questions) and a salesperson (pricing questions).
 *  - morning_brief: what happened, what's waiting, today's diary, goals, and what the other jobs found
 *  - competitor_watch: named competitors' prices, offers and reviews, and what changed since last time
 *  - research: a one-off question, e.g. what physios in Bristol charge
 *  - reviews: new public reviews and mentions, with suggested replies for the owner to post themselves
 * Nothing here contacts a customer. Research uses web search (charged per search), capped per business per month.
 * The team switches it on per business (use case 'chief_of_staff').
 */

export type CosKind = "morning_brief" | "competitor_watch" | "research" | "reviews";
export const COS_KINDS: Record<CosKind, { name: string; line: string; usesSearch: boolean; schedule: "daily" | "weekly" | "once" }> = {
  morning_brief: { name: "Morning update", line: "Every morning at 6: what came in overnight, what needs you today, your diary and your goals.", usesSearch: false, schedule: "daily" },
  competitor_watch: { name: "Keep tabs on competitors", line: "Every Monday: what your competitors charge, any offers, their reviews, and what's changed.", usesSearch: true, schedule: "weekly" },
  research: { name: "A question for your team", line: "A one-off question, answered with links to where it found things.", usesSearch: true, schedule: "once" },
  reviews: { name: "Check my reviews", line: "Every Monday: new reviews and mentions of your business, with a reply you could post.", usesSearch: true, schedule: "weekly" },
};

export const DEFAULT_MONTHLY_SEARCHES = 200;
const RUN_AT = "06:00";   // local time for scheduled jobs: ready before the working day
const NIL = "00000000-0000-0000-0000-000000000000";

/** When a job should next run, in the business's time zone: daily at 06:00, weekly on Monday at 06:00. */
export function nextRunAt(schedule: string, tz: string, now = new Date()): Date | null {
  if (schedule === "once") return null;
  const today = utcToLocal(now, tz).slice(0, 10);
  let day = today;
  if (schedule === "weekly") {
    const wd = isoWeekday(today);                       // 1 = Monday
    day = addDaysLocal(today, (8 - wd) % 7);
  }
  let at = localToUtc(`${day}T${RUN_AT}`, tz);
  if (at <= now) at = localToUtc(`${addDaysLocal(day, schedule === "weekly" ? 7 : 1)}T${RUN_AT}`, tz);
  return at;
}

/** Searches used this calendar month (UK time) and the cap for this business. */
export async function searchBudget(db: Db): Promise<{ used: number; cap: number }> {
  const r = await one<{ used: number; cap: number | null }>(db,
    `select (select coalesce(sum(searches), 0)::int from cos_reports where created_at >= date_trunc('month', now() at time zone 'Europe/London') at time zone 'Europe/London') as used,
            (select (config->>'monthlySearches')::int from tenant_use_cases where use_case = 'chief_of_staff') as cap`);
  return { used: r?.used ?? 0, cap: r?.cap ?? DEFAULT_MONTHLY_SEARCHES };
}

/** Run one job now. Records a report whatever happens (done, failed, or skipped with the reason). */
export async function runCosJob(tenantId: string, jobId: string, now = new Date()): Promise<string | undefined> {
  return withTenantSession(tenantId, async (db) => {
    const job = await one<any>(db, "select * from cos_jobs where id = $1", [jobId]);
    if (!job) return undefined;
    const tenant = await loadTenant(db, tenantId);
    const kind = job.kind as CosKind;
    const rep = await one<{ id: string }>(db,
      "insert into cos_reports (tenant_id, job_id, kind, title) values (app_current_tenant(), $1, $2, $3) returning id", [job.id, kind, job.title]);
    const reportId = rep!.id;
    const finish = async (fields: Record<string, unknown>, action: string) => {
      const keys = Object.keys(fields);
      await db.query(`update cos_reports set ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")}, finished_at = now() where id = $1`, [reportId, ...keys.map((k) => fields[k])]);
      if (job.schedule === "once") await db.query("update cos_jobs set enabled = false, next_run_at = null where id = $1", [job.id]);
      await audit(db, { tenantId, actor: "system", action, entity: "cos_report", entityId: reportId, detail: { kind, searches: fields.searches ?? 0 } });
    };

    if (!(await useCaseEnabled(db, "chief_of_staff"))) {
      await finish({ status: "skipped", error: "Your team is switched off for this business." }, "cos.skipped");
      return reportId;
    }
    const { used, cap } = await searchBudget(db);
    const maxSearches = COS_KINDS[kind].usesSearch ? Math.min(8, cap - used) : 0;
    if (COS_KINDS[kind].usesSearch && maxSearches <= 0) {
      await finish({ status: "skipped", error: `This month's ${cap} web searches are used up, so online checks pause until next month. The HeyWorkBot team can raise the limit.` }, "cos.skipped");
      return reportId;
    }

    const events: RunEvent[] = [];
    const agents = await loadAgents(db, (tenant.settings as any).agentVersions ?? {});
    const ctx: ToolContext = { db, tenant, conversationId: NIL, contactId: NIL, now };
    try {
      let out: any, summary: string, title = job.title;
      if (kind === "morning_brief") {
        out = await runAgent<any>(agents.chief_of_staff, await briefFacts(db, tenant, now), ctx, events);
        summary = out.headline;
      } else {
        const previous = await one<any>(db,
          "select summary, body from cos_reports where job_id = $1 and status = 'done' and id <> $2 order by created_at desc limit 1", [job.id, reportId]);
        const def = { ...agents.researcher, maxSearches };
        out = await runAgent<any>(def, {
          task: kind, role: job.brief?.role === "sales" ? "sales" : "marketing", brief: job.brief, today: utcToLocal(now, tenant.settings.timezone).slice(0, 10),
          previous: previous ? { summary: previous.summary, findings: (previous.body?.findings ?? []).map((f: any) => ({ about: f.about, headline: f.headline })) } : null,
        }, ctx, events);
        // Code checks the agent's work: a finding without a source is dropped.
        out.findings = (out.findings ?? []).filter((f: any) => Array.isArray(f.sources) && f.sources.some((u: string) => /^https?:\/\//.test(u)));
        summary = out.summary; title = out.title || job.title;
      }
      const e = events.filter((x) => x.step === "agent");
      await finish({
        status: "done", title, summary, body: JSON.stringify(out),
        searches: e.reduce((s, x) => s + (x.searches ?? 0), 0),
        input_tokens: e.reduce((s, x) => s + (x.inputTokens ?? 0), 0), output_tokens: e.reduce((s, x) => s + (x.outputTokens ?? 0), 0),
        model: e.at(-1)?.model ?? null,
      }, "cos.report_ready");
    } catch (err: any) {
      await finish({ status: "failed", error: String(err?.message ?? err).slice(0, 300) }, "cos.failed");
    }
    return reportId;
  });
}

/** What the morning brief is written from: counts and short facts only, no message text or contact details. */
export async function briefFacts(db: Db, tenant: Tenant, now = new Date()) {
  const tz = tenant.settings.timezone;
  const last = await one<{ at: Date }>(db, "select max(created_at) as at from cos_reports where kind = 'morning_brief' and status = 'done'");
  const since = last?.at && now.getTime() - new Date(last.at).getTime() < 3 * 86_400_000 ? new Date(last.at) : new Date(now.getTime() - 86_400_000);
  const c = await one<any>(db,
    `select
       (select count(*)::int from messages where direction = 'in' and received_at > $1) as messages_in,
       (select count(*)::int from conversations where created_at > $1) as new_enquiries,
       (select count(*)::int from drafts where status in ('sent', 'manual') and decided_at > $1) as replies_sent,
       (select count(*)::int from drafts where auto_sent and status = 'sent' and decided_at > $1) as sent_automatically,
       (select count(*)::int from drafts where status = 'pending_approval') as replies_to_approve,
       (select count(*)::int from runs where outcome = 'escalated' and finished_at > $1) as passed_to_you,
       (select count(*)::int from audit_log where action = 'booking.confirmed' and at > $1) as booked`, [since]);
  const todayLocal = utcToLocal(now, tz).slice(0, 10);
  const bookings = await many<{ start_at: Date; service: string | null }>(db,
    "select start_at, service from holds where status = 'confirmed' and start_at >= $1 and start_at < $2 order by start_at",
    [localToUtc(`${todayLocal}T00:00`, tz), localToUtc(`${addDaysLocal(todayLocal, 1)}T00:00`, tz)]);
  const goals = (await goalsWithProgress(db, tz)).filter((g) => g.status === "active")
    .map((g) => ({ goal: g.title, thisMonth: g.progress.value, target: g.target, unit: g.unit, onTrack: g.progress.onTrack }));
  const reports = (await many<{ title: string; summary: string; kind: string; role: string | null }>(db,
    `select r.title, r.summary, r.kind, j.brief->>'role' as role from cos_reports r left join cos_jobs j on j.id = r.job_id
     where r.status = 'done' and r.kind <> 'morning_brief' and r.created_at > $1 order by r.created_at`, [since]))
    .map((r) => ({ who: r.kind === "research" && r.role === "sales" ? "Salesperson" : "Marketing assistant", title: r.title, summary: r.summary }));
  return {
    today: { date: todayLocal, bookings: bookings.map((b) => ({ time: utcToLocal(b.start_at, tz).slice(11), service: b.service })) },
    sinceLastBrief: { from: utcToLocal(since, tz), messagesIn: c.messages_in, newEnquiries: c.new_enquiries, repliesSent: c.replies_sent,
      sentAutomatically: c.sent_automatically, passedToYou: c.passed_to_you, booked: c.booked },
    waiting: { repliesToApprove: c.replies_to_approve },
    mode: tenant.status,
    goals, reports,
  };
}

/** Scheduled sweep: queue every job that's due, for businesses with the chief of staff switched on. */
export async function dueCosJobs(now = new Date()): Promise<{ tenantId: string; jobId: string }[]> {
  const due = await withAdmin((db) => many<{ id: string; tenant_id: string; schedule: string; tz: string }>(db,
    `select j.id, j.tenant_id, j.schedule, coalesce(t.settings->>'timezone', 'Europe/London') as tz from cos_jobs j
     join tenants t on t.id = j.tenant_id
     join tenant_use_cases u on u.tenant_id = j.tenant_id and u.use_case = 'chief_of_staff' and u.enabled
     where j.enabled and j.next_run_at <= $1 and t.status <> 'closed'`, [now]));
  for (const j of due) {
    await withTenant(j.tenant_id, (db) => db.query("update cos_jobs set next_run_at = $2 where id = $1", [j.id, nextRunAt(j.schedule, j.tz, now)]));
  }
  return due.map((j) => ({ tenantId: j.tenant_id, jobId: j.id }));
}
