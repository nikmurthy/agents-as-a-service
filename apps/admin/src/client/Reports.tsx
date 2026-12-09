import { useState } from "react";
import { get } from "../api";
import { useBiz } from "../ctx";
import { Breakdown, Stat, WeekBars } from "../charts";
import { ErrorNote, Loading, useLoad } from "../ui";

// How WorkBot is doing for this business: counts only, from the same definitions as the weekly summary.
const AUTHORSHIP: Record<string, string> = { agent: "WorkBot wrote, you OK'd", agent_edited: "WorkBot wrote, you edited", human: "You wrote", auto: "Sent automatically" };
const CHANNEL: Record<string, string> = { email: "Email", whatsapp: "WhatsApp", web_form: "Website form", checkatrade: "Checkatrade", facebook: "Facebook", instagram: "Instagram", sms: "Text" };
export const minutes = (m: number | null) => (m == null ? "–" : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 6) / 10} hrs` : `${Math.round(m / 144) / 10} days`);

export function Reports() {
  const { id } = useBiz();
  const [weeks, setWeeks] = useState(12);
  const { data, error } = useLoad(() => get(`/businesses/${id}/reports?weeks=${weeks}`), [id, weeks]);
  return (
    <section className="reports">
      <header className="chead row-head">
        <div><span className="mono">How it's going</span><h1>Reports</h1></div>
        <div className="period" role="group" aria-label="Period">
          {[4, 12, 26].map((w) => <button key={w} aria-pressed={weeks === w} onClick={() => setWeeks(w)}>{w} weeks</button>)}
        </div>
      </header>
      {error ? <ErrorNote message={error} /> : !data ? <Loading /> : <Body d={data} />}
    </section>
  );
}

function Body({ d }: { d: any }) {
  const t = d.totals;
  const authorship = Object.entries(AUTHORSHIP).map(([k, label]) => ({ label, value: d.authorship.find((a: any) => a.authorship === k)?.n ?? 0 }));
  return (
    <>
      <div className="stats">
        <Stat label="New enquiries" value={t.enquiries} />
        <Stat label="Replies sent" value={t.replies_sent} />
        <Stat label="Typical time to reply" value={minutes(t.median_minutes)} note="Half of replies went faster than this" />
        <Stat label="Bookings confirmed" value={t.booked} />
        <Stat label="Quotes chased" value={t.chased} />
        <Stat label="Feedback asked for" value={t.feedback} />
        <Stat label="Passed to you" value={t.escalated} note="Complaints, emergencies, health questions" />
      </div>
      <div className="charts">
        <WeekBars title="New enquiries each week" unit="enquiries" data={d.perWeek.map((w: any) => ({ week: w.week, value: w.enquiries }))} />
        <WeekBars title="Replies sent each week" unit="replies" data={d.perWeek.map((w: any) => ({ week: w.week, value: w.replies }))} />
        <Breakdown title="Who wrote what was sent" unit="messages" rows={authorship} />
        <Breakdown title="Where enquiries came from" unit="enquiries" rows={d.channels.map((c: any) => ({ label: CHANNEL[c.channel] ?? c.channel, value: c.n }))} />
      </div>
      <p className="muted small">Counts only: no message text is used for reports. Your goals are on the Goals page.</p>
    </>
  );
}
