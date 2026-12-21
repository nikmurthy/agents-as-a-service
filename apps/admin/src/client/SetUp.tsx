import { useState } from "react";
import { Link } from "react-router-dom";
import { post } from "../api";
import { ErrorNote, useAction } from "../ui";
import { useBiz } from "../ctx";
import { Icon, type IconName } from "../icons";
import { SetupChecklist } from "../pages/Setup";
import { ModeCard } from "./Mode";

// Everything you set once, in one place: how WorkBot replies, your details, connections, people, data.
export function SetUp() {
  const { id, canManage, isAdmin } = useBiz();
  const places: [string, string, string, IconName, boolean?][] = [
    ["goals", "Goals", "What you want WorkBot to help with, and how this month is going.", "star"],
    ["flows", "How WorkBot works", "What it does with each message, what you approve, and Try it.", "flow"],
    ["canvas", "Canvas", "See the steps as boxes, drag them around, and add or remove the extra ones.", "map"],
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

      <ModeCard />
      {isAdmin && <ClearHistory />}
    </section>
  );
}

// Team only: start a demo business again from a clean slate. Not offered to owners, and refused for a business that has paid.
function ClearHistory() {
  const { id, business } = useBiz();
  const [name, setName] = useState("");
  const [done, setDone] = useState<string>();
  const act = useAction();
  return (
    <div className="ccard">
      <h2>Clear all customer history</h2>
      <p className="muted small">For demos and screen recordings. Deletes every customer, conversation and reply for {business.name}, and starts the Audit screen afresh (the full record is kept behind the scenes). Settings and connections stay. This can't be undone.</p>
      <input aria-label="Type the business name to confirm" placeholder={`Type ${business.name} to confirm`} value={name} onChange={(e) => setName(e.target.value)} />
      <button className="danger" disabled={act.busy || name.trim().toLowerCase() !== business.name.trim().toLowerCase()}
        onClick={() => act.run(async () => { const r = await post(`/businesses/${id}/clear-history`, { confirm: name }); setDone(`Cleared ${r.contacts} customers and their history.`); setName(""); })}>
        {act.busy ? "Clearing…" : "Clear history"}</button>
      {done && <p className="note">{done}</p>}
      <ErrorNote message={act.error} />
    </div>
  );
}
