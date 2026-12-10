import { many, one, withAdmin, type Db } from "./db.js";
import { costUsd } from "./agents/pricing.js";

// Reports: counts only, never message text or contact details. Definitions match the weekly summary
// (weekly-summary.ts) so the numbers agree everywhere.

const weeksBack = (weeks: number) => Math.min(Math.max(Math.round(weeks), 1), 52);

/** One business, over the last N weeks (run inside withTenant: row-level security scopes every query). */
export async function ownerReport(db: Db, weeks: number, now = new Date()) {
  const w = weeksBack(weeks);
  const since = new Date(now.getTime() - w * 7 * 86_400_000);
  const totals = await one<any>(db,
    `select
       (select count(*)::int from conversations where created_at > $1 and created_at <= $2) as enquiries,
       (select count(*)::int from messages where direction = 'in' and received_at > $1 and received_at <= $2) as messages_in,
       (select count(*)::int from drafts where kind = 'reply' and status in ('sent', 'manual') and decided_at > $1 and decided_at <= $2) as replies_sent,
       (select percentile_cont(0.5) within group (order by extract(epoch from (o.sent_at - m.received_at)) / 60)
          from outbox o join drafts d on d.id = o.draft_id join runs r on r.id = d.run_id join messages m on m.id = r.message_id
          where d.kind = 'reply' and o.status = 'sent' and o.sent_at > $1 and o.sent_at <= $2) as median_minutes,
       (select count(*)::int from audit_log where action = 'booking.confirmed' and at > $1 and at <= $2) as booked,
       (select count(*)::int from drafts where kind = 'chase' and status in ('sent', 'manual') and decided_at > $1 and decided_at <= $2) as chased,
       (select count(*)::int from drafts where kind = 'feedback' and status in ('sent', 'manual') and decided_at > $1 and decided_at <= $2) as feedback,
       (select count(*)::int from runs where outcome = 'escalated' and finished_at > $1 and finished_at <= $2) as escalated`, [since, now]);
  const perWeek = await many<{ week: string; enquiries: number; replies: number }>(db,
    `select to_char(w, 'YYYY-MM-DD') as week,
            (select count(*)::int from conversations c join tenants t on t.id = c.tenant_id where not t.is_test and c.created_at >= w and c.created_at < w + interval '7 days') as enquiries,
            (select count(*)::int from drafts d where d.kind = 'reply' and d.status in ('sent', 'manual') and d.decided_at >= w and d.decided_at < w + interval '7 days') as replies
     from generate_series(date_trunc('week', $1::timestamptz), date_trunc('week', $2::timestamptz), interval '7 days') w order by w`, [since, now]);
  const authorship = await many<{ authorship: string; n: number }>(db,
    `select coalesce(authorship, 'unknown') as authorship, count(*)::int as n from messages
     where direction = 'out' and received_at > $1 and received_at <= $2 group by 1`, [since, now]);
  const channels = await many<{ channel: string; n: number }>(db,
    `select m.channel, count(distinct m.conversation_id)::int as n from messages m join conversations c on c.id = m.conversation_id
     where m.direction = 'in' and c.created_at > $1 and c.created_at <= $2 group by 1 order by 2 desc`, [since, now]);
  return {
    weeks: w,
    totals: { ...totals, median_minutes: totals.median_minutes == null ? null : Math.round(Number(totals.median_minutes)) },
    perWeek, authorship, channels,
  };
}

/** Every business, for the HeyWorkBot team. A platform-wide sweep, so it reads through withAdmin. */
export async function platformReport(weeks: number, now = new Date()) {
  const w = weeksBack(weeks);
  const since = new Date(now.getTime() - w * 7 * 86_400_000);
  return withAdmin(async (db) => {
    const statuses = await many<{ status: string; n: number }>(db, "select status, count(*)::int as n from tenants where not is_test group by 1");
    const signups = await one<any>(db,
      `select count(*)::int as total, count(*) filter (where created_at > $2::timestamptz - interval '7 days')::int as last_week,
              count(*) filter (where created_at > $1)::int as in_period from waitlist
       where not verify_required or verified_at is not null`  /* unconfirmed emails don't count */, [since, now]);
    const perWeek = await many<{ week: string; signups: number; enquiries: number }>(db,
      `select to_char(w, 'YYYY-MM-DD') as week,
              (select count(*)::int from waitlist s where s.created_at >= w and s.created_at < w + interval '7 days'
                 and (not s.verify_required or s.verified_at is not null)) as signups,
              (select count(*)::int from conversations c where c.created_at >= w and c.created_at < w + interval '7 days') as enquiries
       from generate_series(date_trunc('week', $1::timestamptz), date_trunc('week', $2::timestamptz), interval '7 days') w order by w`, [since, now]);
    const businesses = await many<any>(db,
      `select t.id, t.name, t.status,
              (select count(*)::int from conversations c where c.tenant_id = t.id and c.created_at > $1) as enquiries,
              (select count(*)::int from drafts d where d.tenant_id = t.id and d.kind = 'reply' and d.status in ('sent', 'manual') and d.decided_at > $1) as replies_sent,
              (select count(*)::int from drafts d where d.tenant_id = t.id and d.auto_sent and d.status = 'sent' and d.decided_at > $1) as sent_automatically,
              (select count(*)::int from observations o where o.tenant_id = t.id and o.created_at > $1) as watched
       from tenants t where t.status <> 'closed' and not t.is_test order by enquiries desc, t.name`, [since]);
    const usage = await many<{ tenant_id: string; model: string; i: string; o: string }>(db,
      `select r.tenant_id, e.model, sum(coalesce(e.input_tokens, 0)) as i, sum(coalesce(e.output_tokens, 0)) as o
       from run_events e join runs r on r.id = e.run_id where e.model is not null and r.created_at > $1 group by 1, 2`, [since]);
    const cost = new Map<string, number>();
    let unpriced = 0;
    for (const u of usage) {
      const c = costUsd(u.model, Number(u.i), Number(u.o));
      if (c == null) { if (u.model !== "mock") unpriced++; continue; }
      cost.set(u.tenant_id, (cost.get(u.tenant_id) ?? 0) + c);
    }
    const rows = businesses.map((b) => ({ ...b, ai_cost_usd: Math.round((cost.get(b.id) ?? 0) * 100) / 100 }));
    return {
      weeks: w, statuses, signups, perWeek, businesses: rows,
      totals: {
        enquiries: rows.reduce((s, b) => s + b.enquiries, 0),
        replies_sent: rows.reduce((s, b) => s + b.replies_sent, 0),
        ai_cost_usd: Math.round(rows.reduce((s, b) => s + b.ai_cost_usd, 0) * 100) / 100,
        unpriced_models: unpriced,
      },
    };
  });
}
