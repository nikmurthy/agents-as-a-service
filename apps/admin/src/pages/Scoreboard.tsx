import { get } from "../api";
import { Empty, ErrorNote, Loading, Page, useLoad, when } from "../ui";
import { Link } from "react-router-dom";

// The first-customer scoreboard: how many businesses are live on the free trial, against the January goal.
// Live = an inbound channel connected and one real enquiry handled. Test businesses and closed ones don't count.
const STAGE: Record<string, { label: string; tone: string; next: string }> = {
  live: { label: "Live", tone: "good", next: "Ask them for a quote about how it's going, and for a referral." },
  waiting: { label: "Waiting for a first enquiry", tone: "warn", next: "Channel connected. Send a test enquiry or check enquiries are arriving." },
  needs_channel: { label: "Needs a channel", tone: "warn", next: "Connect Gmail, WhatsApp, a web form or Checkatrade (Connections)." },
  needs_details: { label: "Needs business details", tone: "bad", next: "Add services, prices and a sign-off (Settings)." },
};
const ORDER = ["live", "waiting", "needs_channel", "needs_details"];

export function Scoreboard() {
  const { data, error } = useLoad(() => get("/platform/scoreboard"), []);
  if (error) return <ErrorNote message={error} />;
  if (!data) return <Loading />;
  const { goal, funnel, businesses } = data;
  const pct = Math.min(100, Math.round((goal.live / goal.target) * 100));
  const steps: [string, number][] = [
    ["Signed up on the website", funnel.signups], ["Business created", funnel.businesses],
    ["Business details done", funnel.detailsDone], ["Channel connected", funnel.channelConnected], ["Live", funnel.live],
  ];
  const sorted = [...businesses].sort((a: any, b: any) => ORDER.indexOf(a.stage) - ORDER.indexOf(b.stage));
  return (
    <Page title="First customers" eyebrow="Admin only">
      <div className="card">
        <p className="score-figure"><strong>{goal.live}</strong> <span className="muted">of {goal.target} {goal.label} by {new Date(goal.deadline).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</span></p>
        <div className="score-bar" role="progressbar" aria-valuenow={goal.live} aria-valuemin={0} aria-valuemax={goal.target} aria-label="Live businesses against the goal"><span style={{ width: `${pct}%` }} /></div>
        <p className="muted small">
          {goal.daysLeft} days left.
          {goal.perWeekNeeded === null ? " The deadline has passed." : goal.perWeekNeeded === 0 ? " Goal reached." : ` About ${goal.perWeekNeeded} new live ${goal.perWeekNeeded === 1 ? "business" : "businesses"} a week from here to get there.`}
          {" "}Live means a channel is connected and one real enquiry has been handled.
        </p>
      </div>

      <h2 className="score-label">Where people are</h2>
      <div className="card flush-card">
        {steps.map(([label, n], i) => (
          <div key={label} className="row">
            <span>{label}</span>
            <span className="row-meta"><strong>{n}</strong>{i === 0 && funnel.signupsNotSetUp > 0 && <span className="pill warn">{funnel.signupsNotSetUp} not set up yet</span>}</span>
          </div>
        ))}
      </div>

      <h2 className="score-label">Each business</h2>
      {!sorted.length ? <Empty>No real businesses yet. Test businesses are left out.</Empty> : (
        <div className="list">
          {sorted.map((b: any) => (
            <Link key={b.id} to={`/b/${b.id}`} className="row">
              <div><strong>{b.name}</strong><div className="muted small">{STAGE[b.stage]?.next}</div></div>
              <div className="row-meta">
                <span className={`pill ${STAGE[b.stage]?.tone}`}>{STAGE[b.stage]?.label}</span>
                {b.firstHandledAt && <span className="muted small">first reply {when(b.firstHandledAt)}</span>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </Page>
  );
}
