import type { Db } from "./db.js";
import { many, one } from "./db.js";
import { audit } from "./audit.js";

// Goals an owner sets for WorkBot, and how this month is going against each, worked out from what's on record.
// "Tickets" are enquiries that needed a person: flagged for them, written by them, edited by them, or sent by hand.

export const GOAL_KINDS = {
  revenue: { name: "Increase revenue", unit: "£ this month", better: "up",
    measure: "Jobs marked done this month × your average job value. Or type in your own figure for the month." },
  fewer_tickets: { name: "Reduce tickets", unit: "enquiries needing you this month", better: "down",
    measure: "Enquiries this month that needed you: flagged for you, written or edited by you, or sent by hand." },
  faster_replies: { name: "Reply faster", unit: "minutes to first reply (typical)", better: "down",
    measure: "The middle time between a new enquiry arriving and the first reply going out, this month." },
  more_bookings: { name: "More bookings", unit: "bookings this month", better: "up",
    measure: "Times customers picked and WorkBot confirmed, this month." },
  win_quotes: { name: "Win more quotes", unit: "% of quotes won", better: "up",
    measure: "Of the quotes marked sent this month, how many jobs were then marked done." },
  more_feedback: { name: "More feedback and reviews", unit: "feedback requests this month", better: "up",
    measure: "Customers asked for feedback this month." },
  custom: { name: "Something else", unit: "", better: "up", measure: "You type in this month's figure." },
} as const;
export type GoalKind = keyof typeof GOAL_KINDS;

export interface Goal {
  id: string; kind: GoalKind; title: string; target: number; job_value: number | null; manual_value: number | null; manual_month: string | null;
  due_on: string | null; notes: string | null; status: "active" | "achieved" | "archived"; created_at: string;
}

// The start of this month in the business's time zone. The zone is checked to be a plain IANA name before use.
const safeTz = (tz: string) => (/^[A-Za-z][A-Za-z0-9_+\-]*(\/[A-Za-z0-9_+\-]+)*$/.test(tz) ? tz : "Europe/London");
const MONTH = (tz: string) => `(date_trunc('month', now() at time zone '${safeTz(tz)}') at time zone '${safeTz(tz)}')`;
const thisMonth = (tz: string) => new Date().toLocaleDateString("en-CA", { timeZone: tz }).slice(0, 7);

/** This month's figure for a goal, or null when there's nothing to go on yet. */
async function measure(db: Db, g: Goal, tz: string): Promise<{ value: number | null; estimated?: boolean; context?: string }> {
  const m = MONTH(tz);
  if (g.manual_value != null && g.manual_month === thisMonth(tz)) return { value: Number(g.manual_value), context: "The figure you typed in for this month." };
  switch (g.kind) {
    case "revenue": {
      const r = await one<{ n: number }>(db, `select count(*)::int as n from conversations where completed_at >= ${m}`);
      if (g.job_value == null) return { value: null, context: `${r!.n} jobs done this month. Add your average job value, or type in a figure.` };
      return { value: r!.n * Number(g.job_value), estimated: true, context: `${r!.n} jobs done × £${Number(g.job_value)}.` };
    }
    case "fewer_tickets": {
      const r = await one<{ needed: number; total: number }>(db,
        `with c as (select distinct conversation_id as id from messages where direction = 'in' and received_at >= ${m})
         select count(*)::int as total,
                count(*) filter (where exists (select 1 from drafts d where d.conversation_id = c.id and d.created_at >= ${m}
                  and (d.needs_attention or d.written_by = 'human' or d.status = 'manual' or (d.status = 'sent' and d.body <> d.original_body)))
                  or exists (select 1 from messages o where o.conversation_id = c.id and o.direction = 'out' and o.authorship = 'human' and o.received_at >= ${m}))::int as needed
         from c`);
      return { value: r!.needed, context: `${r!.needed} of ${r!.total} enquiries this month needed you.` };
    }
    case "faster_replies": {
      const r = await one<{ mins: number | null; n: number }>(db,
        `with firsts as (
           select c.id, min(i.received_at) as asked,
                  (select min(o.received_at) from messages o where o.conversation_id = c.id and o.direction = 'out' and o.received_at >= min(i.received_at)) as answered
           from conversations c join messages i on i.conversation_id = c.id and i.direction = 'in'
           group by c.id having min(i.received_at) >= ${m})
         select percentile_cont(0.5) within group (order by extract(epoch from answered - asked) / 60)::float as mins, count(answered)::int as n
         from firsts where answered is not null`);
      return r?.n ? { value: Math.round(r.mins!), context: `Across ${r.n} enquiries answered this month.` } : { value: null, context: "No enquiries answered yet this month." };
    }
    case "more_bookings": {
      const r = await one<{ n: number }>(db, `select count(*)::int as n from holds where status = 'confirmed' and created_at >= ${m}`);
      return { value: r!.n };
    }
    case "win_quotes": {
      const r = await one<{ quoted: number; won: number }>(db,
        `select count(*)::int as quoted, count(completed_at)::int as won from conversations where quoted_at >= ${m}`);
      return r!.quoted ? { value: Math.round((100 * r!.won) / r!.quoted), context: `${r!.won} of ${r!.quoted} quotes won.` } : { value: null, context: "No quotes marked sent yet this month." };
    }
    case "more_feedback": {
      const r = await one<{ n: number }>(db, `select count(*)::int as n from conversations where feedback_asked_at >= ${m}`);
      return { value: r!.n };
    }
    default: return { value: null, context: "Type in this month's figure." };
  }
}

export async function goalsWithProgress(db: Db, tz: string, includeArchived = false) {
  const goals = await many<Goal>(db, `select * from goals ${includeArchived ? "" : "where status <> 'archived'"} order by status, created_at`);
  return Promise.all(goals.map(async (g) => {
    const k = GOAL_KINDS[g.kind];
    const p = await measure(db, g, tz);
    const target = Number(g.target);
    const onTrack = p.value == null ? null : k.better === "down" ? p.value <= target : p.value >= target;
    const pct = p.value == null || target === 0 ? null : k.better === "down"
      ? Math.max(0, Math.min(100, Math.round((target / Math.max(p.value, 0.0001)) * 100)))
      : Math.max(0, Math.min(100, Math.round((p.value / target) * 100)));
    return { ...g, target, job_value: g.job_value == null ? null : Number(g.job_value), manual_value: g.manual_value == null ? null : Number(g.manual_value),
      kindName: k.name, unit: k.better && g.kind !== "custom" ? k.unit : "", better: k.better, measure: k.measure,
      progress: { ...p, onTrack, pct, month: thisMonth(tz) } };
  }));
}

export async function saveGoal(db: Db, tenantId: string, actor: { memberId: string | null; audit: string }, id: string | null, g: Partial<Goal>, tz: string) {
  const manualMonth = g.manual_value != null ? thisMonth(tz) : null;
  if (id) {
    const r = await one<{ id: string }>(db,
      `update goals set title = coalesce($2, title), target = coalesce($3, target), job_value = $4, manual_value = $5, manual_month = $6,
         due_on = $7, notes = $8, status = coalesce($9, status), updated_at = now() where id = $1 returning id`,
      [id, g.title ?? null, g.target ?? null, g.job_value ?? null, g.manual_value ?? null, manualMonth, g.due_on ?? null, g.notes ?? null, g.status ?? null]);
    if (r) await audit(db, { tenantId, actor: actor.audit, action: g.status === "archived" ? "goal.archived" : "goal.updated", entity: "goal", entityId: id, detail: { kind: g.kind ?? null, status: g.status ?? null } });
    return r?.id;
  }
  const r = await one<{ id: string }>(db,
    `insert into goals (tenant_id, kind, title, target, job_value, manual_value, manual_month, due_on, notes, created_by)
     values (app_current_tenant(), $1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
    [g.kind, g.title, g.target, g.job_value ?? null, g.manual_value ?? null, manualMonth, g.due_on ?? null, g.notes ?? null, actor.memberId]);
  await audit(db, { tenantId, actor: actor.audit, action: "goal.created", entity: "goal", entityId: r!.id, detail: { kind: g.kind } });
  return r!.id;
}

/** Who wrote what was sent, over the last so many days: counts by authorship and the typical edit. */
export async function authorshipSummary(db: Db, days: number) {
  const rows = await many<{ authorship: string | null; n: number; edited: number | null }>(db,
    `select authorship, count(*)::int as n, avg(edit_ratio)::float as edited from messages
     where direction = 'out' and received_at > now() - make_interval(days => $1) group by authorship`, [days]);
  const get = (a: string | null) => rows.find((r) => r.authorship === a);
  return {
    days,
    agent: get("agent")?.n ?? 0,
    agentEdited: get("agent_edited")?.n ?? 0,
    human: get("human")?.n ?? 0,
    auto: get("auto")?.n ?? 0,
    notRecorded: get(null)?.n ?? 0,
    typicalEditPct: get("agent_edited")?.edited != null ? Math.round(get("agent_edited")!.edited! * 100) : null,
  };
}
