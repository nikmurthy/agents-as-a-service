import { useState } from "react";
import { Link } from "react-router-dom";
import { get } from "../api";
import { Stat, WeekBars } from "../charts";
import { ErrorNote, Loading, Page, Status, useLoad } from "../ui";

// Across every business, for the HeyWorkBot admins: sign-ups, trials, usage and AI cost.
const usd = (n: number) => `$${n.toFixed(2)}`;

export function TeamReports() {
  const [weeks, setWeeks] = useState(12);
  const { data: d, error } = useLoad(() => get(`/platform/reports?weeks=${weeks}`), [weeks]);
  const period = (
    <div className="period" role="group" aria-label="Period">
      {[4, 12, 26].map((w) => <button key={w} aria-pressed={weeks === w} onClick={() => setWeeks(w)}>{w} weeks</button>)}
    </div>
  );
  if (error) return <ErrorNote message={error} />;
  if (!d) return <Loading />;
  const st = (s: string) => d.statuses.find((x: any) => x.status === s)?.n ?? 0;
  return (
    <Page title="Reports" eyebrow="Admin only" actions={period}>
      <div className="stats">
        <Stat label="Sign-ups" value={d.signups.total} note={`${d.signups.last_week} in the last 7 days`} />
        <Stat label="Being set up" value={st("onboarding")} />
        <Stat label="Watch only" value={st("watching")} />
        <Stat label="On" value={st("active")} note={st("paused") ? `${st("paused")} paused` : undefined} />
        <Stat label={`Enquiries (${d.weeks} wks)`} value={d.totals.enquiries} />
        <Stat label={`Replies sent (${d.weeks} wks)`} value={d.totals.replies_sent} />
        <Stat label={`AI cost (${d.weeks} wks)`} value={usd(d.totals.ai_cost_usd)} note={d.totals.unpriced_models ? "Some models have no price set" : "From Claude token counts"} />
      </div>
      <div className="charts">
        <WeekBars title="Website sign-ups each week" unit="sign-ups" data={d.perWeek.map((w: any) => ({ week: w.week, value: w.signups }))} />
        <WeekBars title="Enquiries each week, all businesses" unit="enquiries" data={d.perWeek.map((w: any) => ({ week: w.week, value: w.enquiries }))} />
      </div>
      <h2 className="section-label">By business</h2>
      <div className="card table-card">
        <table className="table">
          <thead><tr><th>Business</th><th>Status</th><th>Enquiries</th><th>Replies sent</th><th>Sent automatically</th><th>Watched</th><th>AI cost</th></tr></thead>
          <tbody>
            {d.businesses.map((b: any) => (
              <tr key={b.id}>
                <td><Link to={`/b/${b.id}`}>{b.name}</Link></td><td><Status value={b.status} /></td>
                <td>{b.enquiries}</td><td>{b.replies_sent}</td><td>{b.sent_automatically}</td><td>{b.watched}</td><td>{usd(b.ai_cost_usd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">Sign-ups come from the website. Costs are estimates from token counts; the Claude Console has the bill.</p>
    </Page>
  );
}
