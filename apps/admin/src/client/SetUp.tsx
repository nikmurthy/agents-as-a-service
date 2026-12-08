import { Link } from "react-router-dom";
import { put } from "../api";
import { useBiz } from "../ctx";
import { Icon, type IconName } from "../icons";
import { ErrorNote, useAction } from "../ui";
import { SetupChecklist } from "../pages/Setup";

// Everything you set once, in one place: how WorkBot replies, your details, connections, people, data.
export function SetUp() {
  const { id, business, canManage, isAdmin } = useBiz();
  const pause = useAction();
  const paused = business.status === "paused";
  const places: [string, string, string, IconName, boolean?][] = [
    ["goals", "Goals", "What you want WorkBot to help with, and how this month is going.", "star"],
    ["flows", "How WorkBot works", "What it does with each message, what you approve, and Try it.", "flow"],
    ["settings", "Your business", "Name, sign-off, services and prices, hours, area, how you sound.", "pen"],
    ["connections", "Connections", "Email, calendar, WhatsApp, your website form, Checkatrade and other systems you use.", "link"],
    ["people", "People", "Who can approve replies, and their WhatsApp numbers.", "people"],
    ["data", "Data requests", "Export, erase or stop contacting a person.", "lock", true],
  ];
  return (
    <section className="setup">
      <header className="chead"><span className="mono">Set it once</span><h1>Set-up</h1></header>
      <SetupChecklist />
      <div className="cplaces">
        {places.filter(([, , , , owners]) => !owners || canManage).map(([to, title, line, icon]) => (
          <Link key={to} to={`/b/${id}/${to}`} className="ccard place">
            <span className="place-icon"><Icon name={icon} size={22} /></span>
            <span><strong>{title}</strong><span className="muted small">{line}</span></span>
            <Icon name="chevron" size={18} />
          </Link>
        ))}
      </div>

      {business.status === "onboarding" && (
        <div className="ccard">
          <h2>Switch on</h2>
          <p className="muted">Nothing is written for customers until this business is switched on.</p>
          <ErrorNote message={pause.error} />
          {isAdmin
            ? <button className="primary" disabled={pause.busy} onClick={() => pause.run(async () => { await put(`/businesses/${id}/status`, { status: "active" }); location.reload(); })}>Switch on</button>
            : <p className="note">The HeyWorkBot team switches new businesses on once the list above is done.</p>}
        </div>
      )}
      {canManage && (business.status === "active" || paused) && (
        <div className="ccard">
          <h2>{paused ? "WorkBot is paused" : "Pause WorkBot"}</h2>
          <p className="muted">{paused ? "Messages are being kept, but no replies are written. Nothing is lost." : "Stops writing replies, for a holiday or a busy spell. Messages are kept and nothing is lost."}</p>
          <ErrorNote message={pause.error} />
          <button className={paused ? "primary" : ""} disabled={pause.busy} onClick={() => pause.run(async () => { await put(`/businesses/${id}/status`, { status: paused ? "active" : "paused" }); location.reload(); })}>
            {paused ? "Resume" : "Pause"}
          </button>
        </div>
      )}
    </section>
  );
}
