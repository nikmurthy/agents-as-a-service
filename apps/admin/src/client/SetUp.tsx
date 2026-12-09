import { Link } from "react-router-dom";
import { useBiz } from "../ctx";
import { Icon, type IconName } from "../icons";
import { SetupChecklist } from "../pages/Setup";
import { ModeCard } from "./Mode";

// Everything you set once, in one place: how WorkBot replies, your details, connections, people, data.
export function SetUp() {
  const { id, canManage } = useBiz();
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
    </section>
  );
}
