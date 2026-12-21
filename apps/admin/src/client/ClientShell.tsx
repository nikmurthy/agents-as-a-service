import { NavLink, Outlet, useLocation, useMatch } from "react-router-dom";
import { useAuth } from "../auth";
import { get } from "../api";
import { useLoad } from "../ui";
import { Icon, type IconName } from "../icons";
import { panelUrl } from "../panel";
import type { Me } from "../App";
import "./client.css";
import { useEffect } from "react";
import { startTour, tourSeen } from "./tour";

// The client panel's frame (heyworkbot.com/app). Four places only: Inbox, Diary, Audit, Set-up.
// On a computer they sit in a light sidebar; on a phone, in a bar at the bottom within thumb reach.

const STATUS_WORDS: Record<string, string> = { watching: "Watch only", active: "Answering customers", paused: "Paused", onboarding: "Setting up", closed: "Closed" };

export function ClientShell({ me }: { me: Me }) {
  const auth = useAuth();
  const { pathname } = useLocation();
  const id = useMatch("/b/:id/*")?.params.id;
  // Reloaded on every move, so the Inbox count stays right after replies are dealt with.
  const biz = useLoad(() => (id ? get(`/businesses/${id}`) : Promise.resolve(undefined)), [id, pathname]);
  const mine = me.businesses.find((b) => b.id === id);
  const business = biz.data?.business ?? (mine ? { name: mine.name, status: mine.status } : undefined);
  const waiting: number = biz.data?.numbers?.drafts_waiting ?? 0;
  const links: [string, string, IconName][] = [["", "Inbox", "inbox"], ["bookings", "Diary", "calendar"],
    ...(biz.data?.cos ? [["staff", "Your team", "people"] as [string, string, IconName]] : []),
    ["reports", "Reports", "sort"], ["audit", "Audit", "list"], ["setup", "Set-up", "gear"]];
  // Set-up covers the pages it links to, so it stays lit on them.
  const setupPages = /\/(setup|goals|settings|flows|canvas|connections|people|data)(\/|$)/.test(pathname);
  // First visit to a business's Inbox: show the tour once per person (after the page has drawn).
  const onHome = !!id && pathname.replace(/\/$/, "") === `/b/${id}`;
  useEffect(() => {
    if (!onHome || !biz.data || me.tourSeen || tourSeen(me.email)) return;
    const t = setTimeout(() => startTour(me.email), 700);
    return () => clearTimeout(t);
  }, [onHome, !!biz.data, me.email, me.tourSeen]);
  const lit = (to: string) => ({ isActive }: { isActive: boolean }) =>
    (to === "setup" ? isActive || setupPages : to === "" ? isActive || /\/inbox(\/|$)/.test(pathname) : isActive) ? "active" : "";
  return (
    <div className="cshell">
      <aside className="cside">
        <NavLink to="/" className="brand" aria-label="HeyWorkBot home">HeyWork<span>Bot</span></NavLink>
        {id && business && (
          <div className="cbiz" data-tour="business">
            <strong>{business.name}</strong>
            {me.businesses.find((b) => b.id === id)?.role === "staff" && (biz.data?.locations ?? []).length === 1 && (biz.data?.locations?.[0]?.name !== business.name) && <span className="muted"> · {biz.data.locations[0].name}</span>}
            <span className={`biz-status ${business.status}`}><i aria-hidden="true" />{STATUS_WORDS[business.status] ?? business.status}</span>
            {me.businesses.length > 1 && <NavLink to="/" end className="small">Switch business</NavLink>}
          </div>
        )}
        {id && (
          <nav className="cnav" aria-label="Main">
            {links.map(([to, label, icon]) => (
              <NavLink key={to} end to={`/b/${id}${to ? "/" + to : ""}`} className={lit(to)} data-tour={`nav-${to || "inbox"}`}>
                <Icon name={icon} size={22} /><span>{label}</span>
                {to === "" && waiting > 0 && <span className="count" aria-label={`${waiting} waiting for you`}>{waiting}</span>}
              </NavLink>
            ))}
          </nav>
        )}
        <div className="cfoot">
          {me.isAdmin && <a href={panelUrl("team")} className="strong">Open the team panel</a>}
          {id && biz.data?.business?.features?.referrals && <NavLink to={`/b/${id}/refer`} className="small">Refer a business</NavLink>}
          {id && <button className="link" data-tour="replay" onClick={() => startTour(me.email)}>Show me around</button>}
          <span className="who">{me.email}</span>
          <button className="link" onClick={auth.signOut}>Sign out</button>
        </div>
      </aside>
      <main className="cmain">
        {biz.data?.business?.is_test && <p className="note ctest" role="note"><strong>Test business.</strong> Made-up customers, and nothing is ever sent to anyone. New features show here first.</p>}
        <Outlet context={{ biz }} />
      </main>
    </div>
  );
}
