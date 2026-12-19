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
import { maskForModel } from "../privacy.js";
import { queueNext, type NextStep } from "../automation.js";
import { draftRebooking, draftWinback } from "./repeat-work.js";
import { draftInvoiceReminders, moneySummary } from "../accounting.js";
import { draftReviewReplies } from "../google-business.js";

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

export type CosKind =
  | "morning_brief" | "competitor_watch" | "research" | "reviews"
  | "seasonal_ideas" | "find_work" | "price_check" | "buying" | "hiring" | "funding" | "quote_from_notes"
  | "rebooking" | "win_back" | "invoice_chasing" | "money_summary" | "google_reviews" | "social_posts";
export type Member = "office" | "marketing" | "sales" | "bookkeeper" | "buyer" | "recruiter" | "funding";
type Schedule = "daily" | "weekly" | "monthly" | "once";
export const COS_KINDS: Record<CosKind, { name: string; line: string; usesSearch: boolean; schedule: Schedule; member: Member }> = {
  morning_brief: { name: "Morning update", line: "Every morning at 6: what came in overnight, what needs you today, your diary in a sensible order, renewals coming up and your goals.", usesSearch: false, schedule: "daily", member: "office" },
  competitor_watch: { name: "Keep tabs on competitors", line: "Every Monday: what your competitors charge, any offers, their reviews, and what's changed.", usesSearch: true, schedule: "weekly", member: "marketing" },
  reviews: { name: "Check my reviews", line: "Every Monday: new reviews and mentions of your business, with a reply you could post.", usesSearch: true, schedule: "weekly", member: "marketing" },
  seasonal_ideas: { name: "Seasonal ideas", line: "On the 1st of each month: ideas and offers for the month ahead, and what others nearby are doing.", usesSearch: true, schedule: "monthly", member: "marketing" },
  find_work: { name: "Find new work nearby", line: "Every Monday: new planning applications, local tenders and new businesses near you that could mean work.", usesSearch: true, schedule: "weekly", member: "sales" },
  price_check: { name: "Price check", line: "On the 1st of each month: how your prices compare with others nearby.", usesSearch: true, schedule: "monthly", member: "sales" },
  research: { name: "A question for your team", line: "A one-off question, answered with links to where it found things.", usesSearch: true, schedule: "once", member: "marketing" },
  buying: { name: "Find the best price on materials", line: "Give a list; it compares suppliers' prices and stock.", usesSearch: true, schedule: "once", member: "buyer" },
  hiring: { name: "Find help", line: "Describe who you need; it drafts the advert and suggests where to post it.", usesSearch: true, schedule: "once", member: "recruiter" },
  rebooking: { name: "Rebooking reminders", line: "Every Monday: customers due their next appointment get a reminder to book.", usesSearch: false, schedule: "weekly", member: "sales" },
  win_back: { name: "Win back quiet customers", line: "On the 1st of each month: a friendly hello to customers you haven't heard from in a while.", usesSearch: false, schedule: "monthly", member: "sales" },
  google_reviews: { name: "Reply to Google reviews", line: "Every morning: new Google reviews get a suggested reply, waiting for your OK.", usesSearch: false, schedule: "daily", member: "marketing" },
  social_posts: { name: "Posts from job photos", line: "Send photos of a finished job and get posts for Facebook, Instagram and Google.", usesSearch: false, schedule: "once", member: "marketing" },
  invoice_chasing: { name: "Chase unpaid invoices", line: "Every morning: invoices 7, 14 and 30 days overdue get a polite reminder.", usesSearch: false, schedule: "daily", member: "bookkeeper" },
  money_summary: { name: "Weekly money summary", line: "Every Monday: what came in, what's owed and overdue, and quotes that haven't turned into work.", usesSearch: false, schedule: "weekly", member: "bookkeeper" },
  quote_from_notes: { name: "Turn notes into a quote", line: "Paste your notes from a visit or call; get a draft quote from your price list to check and send.", usesSearch: false, schedule: "once", member: "office" },
  funding: { name: "Grants and funding", line: "On the 1st of each month: grants, schemes and support you might qualify for.", usesSearch: true, schedule: "monthly", member: "funding" },
};

export const MEMBER_NAMES: Record<Member, string> = {
  office: "Office manager", marketing: "Marketing assistant", sales: "Salesperson", bookkeeper: "Bookkeeper", buyer: "Buyer", recruiter: "Recruiter", funding: "Funding finder",
};

export const DEFAULT_MONTHLY_SEARCHES = 200;
const RUN_AT = "06:00";   // local time for scheduled jobs: ready before the working day
const NIL = "00000000-0000-0000-0000-000000000000";

/** When a job should next run, in the business's time zone: 06:00 daily, on Mondays (weekly) or on the 1st (monthly). */
export function nextRunAt(schedule: string, tz: string, now = new Date()): Date | null {
  if (schedule === "once") return null;
  const today = utcToLocal(now, tz).slice(0, 10);
  if (schedule === "monthly") {
    const first = `${today.slice(0, 8)}01`;
    let at = localToUtc(`${first}T${RUN_AT}`, tz);
    if (at <= now) {
      const [y, m] = today.split("-").map(Number);
      const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
      at = localToUtc(`${next}T${RUN_AT}`, tz);
    }
    return at;
  }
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
  const pending: (NextStep | undefined)[] = [];
  const id = await withTenantSession(tenantId, async (db) => {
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

    // Writing to customers: drafts through the usual approval, only while WorkBot is on.
    if (kind === "rebooking" || kind === "win_back") {
      if (tenant.status !== "active") {
        await finish({ status: "skipped", error: "Only runs while WorkBot is on (not in watch mode or paused)." }, "cos.skipped");
        return reportId;
      }
      const r = kind === "rebooking"
        ? await draftRebooking(db, tenant, Math.max(1, Math.min(Number(job.brief?.afterWeeks) || 52, 104)), now)
        : await draftWinback(db, tenant, Math.max(2, Math.min(Number(job.brief?.afterMonths) || 12, 36)), now);
      pending.push(...r.next);
      const auto = r.next.filter((n) => n?.job === "send_outbox").length;   // sent automatically (approveOrAsk queued the send)
      const what = kind === "rebooking" ? "rebooking reminder" : "check-in";
      const summary = !r.made ? `Nobody due a ${what} this time.`
        : `${r.made} ${what}${r.made === 1 ? "" : "s"} written${auto ? `: ${auto} sent automatically, ${r.made - auto} waiting in your Inbox` : ", waiting in your Inbox for your OK"}.`;
      await finish({ status: "done", title: COS_KINDS[kind].name, summary, body: JSON.stringify({ made: r.made, skipped: r.skipped, automatic: auto }) }, "cos.report_ready");
      return reportId;
    }

    // Bookkeeper: reads the connected accounting system (Xero, FreeAgent or QuickBooks).
    if (kind === "invoice_chasing" || kind === "money_summary") {
      const today = utcToLocal(now, tenant.settings.timezone).slice(0, 10);
      try {
        if (kind === "invoice_chasing") {
          if (tenant.status !== "active") {
            await finish({ status: "skipped", error: "Only runs while WorkBot is on (not in watch mode or paused)." }, "cos.skipped");
            return reportId;
          }
          const r = await draftInvoiceReminders(db, tenant, today);
          if (!r) { await finish({ status: "skipped", error: "Connect Xero, FreeAgent or QuickBooks in Connections first." }, "cos.skipped"); return reportId; }
          pending.push(...r.next);
          const auto = r.next.filter((n) => n?.job === "send_outbox").length;
          const summary = !r.made ? `No new overdue invoices to chase in ${r.system}.`
            : `${r.made} payment reminder${r.made === 1 ? "" : "s"} written${auto ? `: ${auto} sent automatically, ${r.made - auto} waiting in your Inbox` : ", waiting in your Inbox for your OK"}.` +
              (r.skipped ? ` ${r.skipped} had no email address (or the customer opted out), so chase those yourself.` : "");
          await finish({ status: "done", title: "Unpaid invoices", summary, body: JSON.stringify({ made: r.made, skipped: r.skipped, automatic: auto, system: r.system }) }, "cos.report_ready");
        } else {
          const m = await moneySummary(db, today);
          if (!m) { await finish({ status: "skipped", error: "Connect Xero, FreeAgent or QuickBooks in Connections first." }, "cos.skipped"); return reportId; }
          const gbp = (n: number | null) => (n == null ? "not available" : `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
          const summary = `Owed to you: ${gbp(m.outstanding)}, of which ${gbp(m.overdue)} is overdue.` + (m.paidIn != null ? ` Paid in this week: ${gbp(m.paidIn)}.` : "") +
            (m.quotesNotHeardBack ? ` ${m.quotesNotHeardBack} quote${m.quotesNotHeardBack === 1 ? "" : "s"} from the last month haven't heard back.` : "");
          await finish({ status: "done", title: "Your week in money", summary, body: JSON.stringify(m) }, "cos.report_ready");
        }
      } catch (e: any) {
        await finish({ status: "failed", error: String(e?.message ?? e).slice(0, 300) }, "cos.failed");
      }
      return reportId;
    }

    const events: RunEvent[] = [];
    const agents = await loadAgents(db, (tenant.settings as any).agentVersions ?? {});
    const ctx: ToolContext = { db, tenant, conversationId: NIL, contactId: NIL, now };
    try {
      let out: any, summary: string, title = job.title;
      if (kind === "morning_brief") {
        const facts = await briefFacts(db, tenant, now);
        out = await runAgent<any>(agents.chief_of_staff, facts, ctx, events);
        out.suggestions = facts.suggestions;   // chosen and worded by code; the model's own list (if any) is replaced
        summary = out.headline;
      } else if (kind === "google_reviews") {
        if (tenant.status !== "active") {
          await finish({ status: "skipped", error: "Only runs while WorkBot is on (not in watch mode or paused)." }, "cos.skipped");
          return reportId;
        }
        const r = await draftReviewReplies(db, tenant, agents.review_replier, now, events);
        if (!r) { await finish({ status: "skipped", error: "Connect your Google Business Profile in Connections first." }, "cos.skipped"); return reportId; }
        pending.push(...r.next);
        const auto = r.next.filter((n) => n?.job === "send_outbox").length;
        out = { made: r.made, forYou: r.forYou, automatic: auto };
        summary = !r.made ? "No new Google reviews." : `${r.made} new Google review${r.made === 1 ? "" : "s"}: ` +
          (auto ? `${auto} repl${auto === 1 ? "y" : "ies"} posted automatically, ${r.made - auto} waiting in your Inbox.` : `suggested replies are waiting in your Inbox.`) +
          (r.forYou ? ` ${r.forYou} need${r.forYou === 1 ? "s" : ""} your eye.` : "");
        title = "Google reviews";
      } else if (kind === "social_posts") {
        // Photos go to the model as images and are deleted straight after, like the notes for a quote.
        const photos = (Array.isArray(job.brief?.photos) ? job.brief.photos : []).slice(0, 3);
        out = await runAgent<any>(agents.social_writer, { note: maskForModel(String(job.brief?.note ?? "")), photoCount: photos.length, attachedImages: photos }, ctx, events);
        summary = out.privacyChecks?.length ? `Ready to copy. Before posting: ${out.privacyChecks.join("; ")}.` : "Posts for Facebook, Instagram and Google, ready to copy.";
        title = out.title || job.title;
        await db.query("update cos_jobs set brief = '{}'::jsonb where id = $1", [job.id]);
      } else if (kind === "quote_from_notes") {
        // The notes may name the customer: mask contact details before the model sees them.
        out = await runAgent<any>(agents.quote_writer, { notes: maskForModel(String(job.brief?.notes ?? "")) }, ctx, events);
        const priced = (out.lines ?? []).filter((l: any) => typeof l.price === "number");
        out.total = priced.length === (out.lines ?? []).length ? Math.round(priced.reduce((t: number, l: any) => t + l.price, 0) * 100) / 100 : null;  // code adds up, not the model
        summary = out.summary; title = out.title || job.title;
        // The notes have done their job: don't keep them.
        await db.query("update cos_jobs set brief = '{}'::jsonb where id = $1", [job.id]);
      } else {
        const previous = await one<any>(db,
          "select summary, body from cos_reports where job_id = $1 and status = 'done' and id <> $2 order by created_at desc limit 1", [job.id, reportId]);
        const def = { ...agents.researcher, maxSearches };
        out = await runAgent<any>(def, {
          task: kind, role: kind === "research" ? (job.brief?.role === "sales" ? "sales" : "marketing") : COS_KINDS[kind].member, brief: job.brief, today: utcToLocal(now, tenant.settings.timezone).slice(0, 10),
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
  for (const n of pending) await queueNext(n);   // after the drafts are saved: the queue uses its own connection
  return id;
}

/**
 * Duties the team could offer to take on, picked by plain rules (never by the model) and only ever offered:
 * nothing is switched on here, the owner presses the button. Same rule as src/automation.ts.
 * Up to two, and a given duty is not offered again within a week of the last time it was shown.
 */
export const SUGGESTION_WORDS: Partial<Record<CosKind, string>> = {
  google_reviews: "Your Google Business Profile is connected. I could draft a reply to each new review for you to approve.",
  invoice_chasing: "Your accounts are connected. I could suggest a polite reminder when an invoice goes overdue, for you to approve.",
  rebooking: "You have customers who have booked more than once. I could suggest a reminder when one is due another visit, for you to approve.",
};
export async function suggestDuties(db: Db, now = new Date()): Promise<{ kind: CosKind; why: string }[]> {
  const on = new Set((await many<{ kind: string }>(db, "select kind from cos_jobs where enabled")).map((r) => r.kind));
  const conns = new Set((await many<{ kind: string }>(db, "select distinct kind from channel_connections where status = 'active'")).map((r) => r.kind));
  const recent = new Set((await many<{ kind: string }>(db,
    `select distinct s->>'kind' as kind from cos_reports r, jsonb_array_elements(case when jsonb_typeof(r.body->'suggestions') = 'array' then r.body->'suggestions' else '[]'::jsonb end) s
     where r.kind = 'morning_brief' and r.status = 'done' and r.created_at > $1`, [new Date(now.getTime() - 7 * 86_400_000)])).map((r) => r.kind));
  const candidates: CosKind[] = [];
  if (conns.has("google_business")) candidates.push("google_reviews");
  if (["xero", "freeagent", "quickbooks"].some((k) => conns.has(k))) candidates.push("invoice_chasing");
  const repeat = await one<{ n: number }>(db, "select count(*)::int as n from (select contact_id from holds where status = 'confirmed' and contact_id is not null group by contact_id having count(*) >= 2) x");
  if ((repeat?.n ?? 0) > 0) candidates.push("rebooking");
  return candidates.filter((k) => !on.has(k) && !recent.has(k)).slice(0, 2).map((kind) => ({ kind, why: SUGGESTION_WORDS[kind]! }));
}

/** Code decides: anything the router says that is not exactly "marketing" or "sales" is "unsure". */
export function chooseMember(raw: unknown): "marketing" | "sales" | "unsure" {
  return raw === "marketing" || raw === "sales" ? raw : "unsure";
}

/** The "Ask your team" box: the router names a team member, code checks it. The question is masked and never audited. */
export async function routeAsk(db: Db, tenant: Tenant, question: string, now = new Date()): Promise<"marketing" | "sales" | "unsure"> {
  const agents = await loadAgents(db, (tenant.settings as any).agentVersions ?? {});
  const ctx: ToolContext = { db, tenant, conversationId: NIL, contactId: NIL, now };
  let member: "marketing" | "sales" | "unsure" = "unsure";
  try { member = chooseMember((await runAgent<any>(agents.team_router, { question: maskForModel(question) }, ctx, [])).member); } catch { /* a failed router means "unsure" */ }
  await audit(db, { tenantId: tenant.id, actor: "system", action: "cos.ask_routed", entity: "tenant", entityId: tenant.id, detail: { member } });
  return member;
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
  const plan = await dayPlan(db, tz, todayLocal, 7);
  const renewals = (await many<{ name: string; due_on: string; days: number }>(db,
    "select name, to_char(due_on, 'YYYY-MM-DD') as due_on, (due_on - current_date)::int as days from cos_renewals where due_on <= current_date + 30 order by due_on"))
    .map((r) => ({ name: r.name, due: r.due_on, ...(r.days < 0 ? { overdueByDays: -r.days } : { inDays: r.days }) }));
  const goals = (await goalsWithProgress(db, tz)).filter((g) => g.status === "active")
    .map((g) => ({ goal: g.title, thisMonth: g.progress.value, target: g.target, unit: g.unit, onTrack: g.progress.onTrack }));
  const reports = (await many<{ title: string; summary: string; kind: string; role: string | null }>(db,
    `select r.title, r.summary, r.kind, j.brief->>'role' as role from cos_reports r left join cos_jobs j on j.id = r.job_id
     where r.status = 'done' and r.kind <> 'morning_brief' and r.created_at > $1 order by r.created_at`, [since]))
    .map((r) => ({ who: MEMBER_NAMES[r.kind === "research" ? (r.role === "sales" ? "sales" : "marketing") : COS_KINDS[r.kind as CosKind]?.member ?? "marketing"], title: r.title, summary: r.summary }));
  return {
    today: { date: todayLocal, bookings: plan.days[0]?.visits ?? [], warnings: plan.days[0]?.warnings ?? [] },
    comingDays: plan.days.slice(1).filter((d) => d.warnings.length).map((d) => ({ date: d.date, warnings: d.warnings })),
    renewals,
    sinceLastBrief: { from: utcToLocal(since, tz), messagesIn: c.messages_in, newEnquiries: c.new_enquiries, repliesSent: c.replies_sent,
      sentAutomatically: c.sent_automatically, passedToYou: c.passed_to_you, booked: c.booked },
    waiting: { repliesToApprove: c.replies_to_approve },
    mode: tenant.status,
    goals, reports,
    suggestions: await suggestDuties(db, now),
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

/**
 * The diary in a sensible order: each day's confirmed visits with their area (postcode district only), and plain
 * warnings when a day zig-zags between areas, has back-to-back visits in different areas, or runs past working hours.
 * Times are fixed by the customer, so this flags rather than moves anything.
 */
export async function dayPlan(db: Db, tz: string, fromLocal: string, days: number) {
  const rows = await many<{ start_at: Date; end_at: Date; service: string | null; postcode: string | null }>(db,
    `select h.start_at, h.end_at, h.service,
            (select r.triage->>'postcode' from runs r join messages m on m.id = r.message_id
              where m.conversation_id = h.conversation_id and r.triage->>'postcode' is not null order by r.created_at desc limit 1) as postcode
     from holds h where h.status = 'confirmed' and h.start_at >= $1 and h.start_at < $2 order by h.start_at`,
    [localToUtc(`${fromLocal}T00:00`, tz), localToUtc(`${addDaysLocal(fromLocal, days)}T00:00`, tz)]);
  const settings = await one<{ settings: any }>(db, "select settings from tenants where id = app_current_tenant()");
  const hours = settings?.settings?.workingHours ?? {};
  const out: { date: string; visits: { time: string; until: string; service: string | null; area: string | null }[]; warnings: string[] }[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDaysLocal(fromLocal, i);
    const visits = rows.filter((r) => utcToLocal(r.start_at, tz).startsWith(date)).map((r) => ({
      time: utcToLocal(r.start_at, tz).slice(11), until: utcToLocal(r.end_at, tz).slice(11), service: r.service,
      area: r.postcode ? String(r.postcode).trim().toUpperCase().split(/\s+/)[0].replace(/^([A-Z]{1,2}\d[A-Z\d]?)\d[A-Z]{2}$/, "$1") : null,
    }));
    const warnings: string[] = [];
    const areas = visits.map((v) => v.area).filter(Boolean) as string[];
    const seen: string[] = [];
    for (const a of areas) { if (seen.length && seen.at(-1) !== a && seen.includes(a)) { warnings.push(`Back and forth between areas (${areas.join(" → ")}): worth asking a customer to swap if they can.`); break; } seen.push(a); }
    for (let k = 1; k < visits.length; k++) {
      const gap = (Date.parse(`${date}T${visits[k].time}`) - Date.parse(`${date}T${visits[k - 1].until}`)) / 60000;
      if (gap < 20 && visits[k].area && visits[k - 1].area && visits[k].area !== visits[k - 1].area)
        warnings.push(`Only ${Math.max(gap, 0)} minutes between ${visits[k - 1].area} and ${visits[k].area} at ${visits[k].time}.`);
    }
    // Working hours: { days: [1..7], start: "08:00", end: "17:00" }.
    if (visits.length && hours.end && visits.at(-1)!.until > hours.end) warnings.push(`Runs past your usual finish (${hours.end}).`);
    if (visits.length && Array.isArray(hours.days) && !hours.days.includes(isoWeekday(date))) warnings.push("Booked on a day you don't usually work.");
    out.push({ date, visits, warnings });
  }
  return { days: out };
}
