import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Navigate, NavLink, Outlet, Route, Routes, useLocation, useMatch, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { useAuth } from "./auth";
import { get } from "./api";
import { ErrorNote, Loading, useAction, useLoad } from "./ui";
import { Icon, type IconName } from "./icons";
import { Businesses } from "./pages/Businesses";
import { Overview } from "./pages/Overview";
import { Inbox, Conversation } from "./pages/Inbox";
import { Settings } from "./pages/Settings";
import { Flows } from "./pages/Flows";
import { Connections } from "./pages/Connections";
import { People } from "./pages/People";
import { Bookings } from "./pages/Bookings";
import { Activity, RunDetail } from "./pages/Activity";
import { DataRequests } from "./pages/DataRequests";
import { Agents } from "./pages/Agents";
import { Platform } from "./pages/Platform";
import { Integrations } from "./pages/Integrations";
import { Signups } from "./pages/Signups";
import { Scoreboard } from "./pages/Scoreboard";
import { TeamReports } from "./pages/TeamReports";
import { Reports } from "./client/Reports";
import { ChiefOfStaff, CosReport } from "./client/ChiefOfStaff";
import { Refer } from "./client/Refer";
import { Referrals, Testing } from "./pages/Testing";
import { Seo } from "./pages/Seo";
import { WorkforceMap } from "./pages/Map";
import { panel, panelUrl } from "./panel";
import { ClientShell } from "./client/ClientShell";
import { Today } from "./client/Today";
import { Trail } from "./client/Trail";
import { Audit } from "./client/Audit";
import { SetUp } from "./client/SetUp";
import { Goals } from "./client/Goals";

export interface Me {
  email: string;
  isAdmin: boolean;
  adminNeedsTwoFactor: boolean;
  tourSeen?: boolean; // the first-visit tour has already been shown to this person, on any device
  businesses: { id: string; name: string; slug: string; status: string; role: "owner" | "staff" | "admin" }[];
}

export function App() {
  const auth = useAuth();
  document.title = panel === "team" ? "HeyWorkBot Admin" : "HeyWorkBot";
  if (!auth.ready) return <div className="centre"><Loading /></div>;
  if (auth.error) return <div className="centre"><ErrorNote message={auth.error} /></div>;
  if (!auth.signedIn) return <SignIn />;
  return <Signed />;
}

// The sign-in pages, the two-factor step and the "wrong panel" notes share one frame:
// the client panel is light with WorkBot beside the form, the team panel is all ink.
function AuthFrame({ children, voice }: { children: ReactNode; voice?: boolean }) {
  const team = panel === "team";
  return (
    <div className={`auth ${team ? "team" : "client"}`}>
      <div className="auth-wrap">
        <header className="auth-top">
          <span className="auth-brand">
            <a href="/" className="brand" aria-label="HeyWorkBot home">HeyWork<span>Bot</span></a>
            {team && <span className="team-tag">Admin</span>}
          </span>
          {team ? <span className="mono">heyworkbot.com/admin</span> : <a href="/">Back to heyworkbot.com</a>}
        </header>
        <section className="auth-body">
          {children}
          {voice && !team && (
            <aside className="voice" aria-label="What WorkBot sounds like">
              <span className="eyebrow">You, from the van</span>
              <p className="voice-q">"Hey WorkBot, anything I need to deal with this morning?"</p>
              <span className="eyebrow">WorkBot</span>
              <p className="voice-a">Two. A quote for Sarah, written how you'd say it, and Wednesday's plan. Everything else is answered, and it's all in What happened.</p>
              <span className="bars" aria-hidden="true"><i /><i /><i /><i /><i /><i /></span>
            </aside>
          )}
        </section>
        <footer className="auth-foot">
          <span>Data hosted in London · UK GDPR{team ? "" : " · You decide what gets sent"}</span>
          <span>© 2026 heyworkbot.com</span>
        </footer>
      </div>
    </div>
  );
}

function SignIn() {
  const auth = useAuth();
  const { busy, error, run } = useAction();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const team = panel === "team";
  const submit = (e: FormEvent) => { e.preventDefault(); run(() => auth.signIn(email, password)); };
  return (
    <AuthFrame voice>
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-head">
          <span className="mono">{team ? "Step 1 of 2" : "heyworkbot.com/app"}</span>
          <h1>{team ? "Admin sign-in" : "Sign in to your business"}</h1>
          {team && <p>For HeyWorkBot admins only. Every change you make goes in the audit log with your name.</p>}
        </div>
        <label className="field"><span className="label">Email address</span>
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field"><span className="label">Password</span>
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <ErrorNote message={error} />
        <button className={team ? "primary ink" : "primary"} disabled={busy}>{busy ? "Signing in…" : team ? "Continue" : "Sign in"}</button>
        <p className="auth-switch">{team
          ? <>Running a business on HeyWorkBot? <a href={panelUrl("client")}>Sign in here</a></>
          : <>HeyWorkBot admin? <a href={panelUrl("team")}>Admin sign-in</a></>}</p>
      </form>
    </AuthFrame>
  );
}

function Signed() {
  const auth = useAuth();
  const { data: me, error, reload } = useLoad<Me>(() => get("/me"), []);
  if (error) return <AuthFrame><div className="auth-card"><ErrorNote message={error} /><button onClick={auth.signOut}>Sign out</button></div></AuthFrame>;
  if (!me) return <div className="centre"><Loading /></div>;
  if (me.adminNeedsTwoFactor) return <TwoFactor onDone={async () => { await auth.refresh(); reload(); }} />;
  if (panel === "team" && !me.isAdmin) {
    return (
      <AuthFrame><div className="auth-card">
        <div className="auth-head"><h1>This is the Admin panel</h1>
          <p>It's only for HeyWorkBot admins. Your business is in your own panel.</p></div>
        <a className="button primary" href={panelUrl("client")}>Go to my business</a>
        <button onClick={auth.signOut}>Sign out</button>
      </div></AuthFrame>
    );
  }
  if (!me.isAdmin && !me.businesses.length) {
    return (
      <AuthFrame><div className="auth-card">
        <div className="auth-head"><h1>No business yet</h1>
          <p>{me.email} isn't linked to a business. Ask whoever set up your account to add this email address.</p></div>
        <button onClick={auth.signOut}>Sign out</button>
      </div></AuthFrame>
    );
  }
  // The client panel (/app) has its own simpler frame and pages; the team panel (/admin) keeps its own.
  const client = panel === "client";
  return (
    <Routes>
      <Route element={client ? <ClientShell me={me} /> : <Shell me={me} />}>
        <Route index element={<Home me={me} />} />
        {panel === "team" && <>
          <Route path="agents" element={<Agents />} />
          <Route path="platform" element={<Platform />} />
          <Route path="integrations" element={<Integrations />} />
          <Route path="ai-models" element={<Navigate to="/agents" replace />} />
          <Route path="signups" element={<Signups />} />
          <Route path="scoreboard" element={<Scoreboard />} />
          <Route path="testing" element={<Testing />} />
          <Route path="seo" element={<Seo />} />
          <Route path="referrals" element={<Referrals />} />
          <Route path="reports" element={<TeamReports />} />
          <Route path="map" element={<WorkforceMap />} />
        </>}
        <Route path="b/:id" element={<BusinessFrame me={me} />}>
          <Route index element={client ? <Today /> : <Overview />} />
          <Route path="inbox" element={<Inbox />} />
          <Route path="inbox/:convId" element={client ? <Trail /> : <Conversation />} />
          {client && <>
            <Route path="audit" element={<Audit />} />
            <Route path="setup" element={<SetUp />} />
            <Route path="goals" element={<Goals />} />
            <Route path="reports" element={<Reports />} />
          </>}
          <Route path="settings" element={<Settings />} />
          <Route path="flows" element={<Flows />} />
          {/* Canvas hidden from owners (Dec 2026: it complicated set-up). The screen stays in the code; this sends old links to Flows. */}
          <Route path="canvas" element={<Navigate to="../flows" replace />} />
          <Route path="staff" element={<ChiefOfStaff />} />
          <Route path="staff/:rid" element={<CosReport />} />
          <Route path="refer" element={<Refer />} />
          <Route path="use-cases" element={<Navigate to="../flows" replace />} />
          <Route path="connections" element={<Connections />} />
          <Route path="people" element={<People />} />
          <Route path="bookings" element={<Bookings />} />
          <Route path="activity" element={<Activity />} />
          <Route path="activity/:runId" element={<RunDetail />} />
          <Route path="data" element={<DataRequests />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

function Home({ me }: { me: Me }) {
  if (panel === "client" && me.businesses.length === 1) return <Navigate to={`/b/${me.businesses[0].id}`} replace />;
  return <Businesses me={me} />;
}

const STATUS_WORDS: Record<string, string> = { active: "Answering customers", paused: "Paused", onboarding: "Setting up", closed: "Closed" };

// The sidebar: light in the client panel, ink in the team panel. On a phone it becomes a bar across the top.
/** Team panel only: a red banner when jobs are queued and the worker has stopped picking them up (nothing is being written or sent). */
function WorkerBanner() {
  const w = useLoad(() => get("/platform/worker"), []);
  useEffect(() => { const t = setInterval(w.reload, 60000); return () => clearInterval(t); }, [w.reload]);
  if (w.data?.state !== "stalled") return null;
  return <p className="note error" role="alert"><strong>The worker has stopped.</strong> {w.data.overdueJobs} {w.data.overdueJobs === 1 ? "job is" : "jobs are"} waiting and nothing has picked them up for 10 minutes, so no replies are being written or sent.{w.data.lastRunAt ? ` It last ran at ${new Date(w.data.lastRunAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.` : ""}</p>;
}

function Shell({ me }: { me: Me }) {
  const auth = useAuth();
  const { pathname } = useLocation();
  const id = useMatch("/b/:id/*")?.params.id;
  // Reloaded on every move, so the Inbox count stays right after replies are dealt with.
  const biz = useLoad(() => (id ? get(`/businesses/${id}`) : Promise.resolve(undefined)), [id, pathname]);
  const team = panel === "team";
  const mine = me.businesses.find((b) => b.id === id);
  const canManage = me.isAdmin || mine?.role === "owner";
  const business = biz.data?.business ?? (mine ? { name: mine.name, status: mine.status } : undefined);
  const waiting: number = biz.data?.numbers?.drafts_waiting ?? 0;
  const bizLinks: [string, string, IconName][] = [
    ["", "Overview", "home"], ["inbox", "Inbox", "inbox"], ["bookings", "Bookings", "calendar"], ["activity", "What happened", "list"],
    ["flows", "Flows", "flow"], ["connections", "Connections", "link"], ["people", "People", "people"], ["settings", "Settings", "gear"],
    ...(canManage ? [["data", "Data requests", "lock"] as [string, string, IconName]] : []),
  ];
  const showSwitcher = team || me.businesses.length > 1;
  return (
    <div className={`shell ${team ? "team" : "client"}`}>
      <aside className="side">
        <div className="side-brand">
          <NavLink to="/" className="brand" aria-label="HeyWorkBot home">HeyWork<span>Bot</span></NavLink>
          {team && <span className="team-tag">Admin</span>}
        </div>
        {team && (
          <nav className="side-nav" aria-label="Admin">
            <NavLink to="/" end><Icon name="briefcase" size={20} />Businesses</NavLink>
            <NavLink to="/signups"><Icon name="people" size={20} />Sign-ups</NavLink>
            <NavLink to="/scoreboard"><Icon name="star" size={20} />First customers</NavLink>
            <NavLink to="/referrals"><Icon name="star" size={20} />Referrals</NavLink>
            <NavLink to="/testing"><Icon name="play" size={20} />Try new things</NavLink>
            <NavLink to="/seo"><Icon name="search" size={20} />Website SEO</NavLink>
            <NavLink to="/reports"><Icon name="sort" size={20} />Reports</NavLink>
            <NavLink to="/map"><Icon name="map" size={20} />Map</NavLink>
            <NavLink to="/agents"><Icon name="bot" size={20} />Agents and AI</NavLink>
            <NavLink to="/integrations"><Icon name="link" size={20} />Integrations</NavLink>
            <NavLink to="/platform"><Icon name="key" size={20} />Keys</NavLink>
          </nav>
        )}
        {id && business && (
          <div className="side-biz">
            <span className="eyebrow">{team ? "Business" : "Your business"}</span>
            <strong>{business.name}</strong>
            <span className={`biz-status ${business.status}`}><i aria-hidden="true" />{STATUS_WORDS[business.status] ?? business.status}</span>
            {showSwitcher && !team && <NavLink to="/" end className="small">Switch business</NavLink>}
          </div>
        )}
        {id && (
          <nav className="side-nav" aria-label="Business sections">
            {bizLinks.map(([to, label, icon]) => (
              <NavLink key={to} end={to === ""} to={`/b/${id}${to ? "/" + to : ""}`}>
                <Icon name={icon} size={20} />{label}
                {to === "inbox" && waiting > 0 && <span className="count" aria-label={`${waiting} waiting`}>{waiting}</span>}
              </NavLink>
            ))}
          </nav>
        )}
        <div className="side-foot">
          {me.isAdmin && <a href={panelUrl(team ? "client" : "team")} className="strong">{team ? "Open the client panel" : "Open the Admin panel"}</a>}
          <span className="who">{me.email}</span>
          <button className="link" onClick={auth.signOut}>Sign out</button>
        </div>
      </aside>
      <main>{team && me.isAdmin && <WorkerBanner />}<Outlet context={{ biz }} /></main>
    </div>
  );
}

function BusinessFrame({ me }: { me: Me }) {
  const { id } = useParams();
  const { biz } = useOutletContext<{ biz: { data?: any; error?: string } }>();
  const mine = me.businesses.find((b) => b.id === id);
  const canManage = me.isAdmin || mine?.role === "owner";
  if (biz.error) return <ErrorNote message={biz.error} />;
  if (!biz.data || biz.data.business.id !== id) return <Loading />;
  return <Outlet context={{ id: id!, business: biz.data.business, canManage, isAdmin: me.isAdmin }} />;
}

function TwoFactor({ onDone }: { onDone: () => void }) {
  const auth = useAuth();
  const nav = useNavigate();
  const { busy, error, run } = useAction();
  const [code, setCode] = useState("");
  const [enrol, setEnrol] = useState<{ id: string; qr: string; secret: string }>();
  const { data: factors } = useLoad(() => auth.factors(), []);
  const verified = factors?.find((f) => f.status === "verified");
  if (!factors) return <div className="centre"><Loading /></div>;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(async () => { await auth.verifyFactor((verified?.id ?? enrol!.id), code); nav("/"); onDone(); });
  };
  return (
    <AuthFrame>
      <form className="auth-card" onSubmit={submit} aria-label="Two-factor check">
        <div className="auth-head">
          <span className="mono">Step 2 of 2</span>
          <h1>Two-factor check</h1>
          <p>{verified ? "Enter the 6-digit code from your authenticator app." : "To keep your customers' details safe, every account needs a code from an authenticator app (such as Google Authenticator or Microsoft Authenticator). Set one up once, then use it each time you sign in."}</p>
        </div>
        {!verified && !enrol && <button type="button" className="primary" onClick={() => run(async () => setEnrol(await auth.enrolFactor()))}>Set up authenticator</button>}
        {enrol && (<>
          <img src={enrol.qr} alt="QR code to scan with your authenticator app" width={180} height={180} />
          <p className="hint">Or type this key in: <code>{enrol.secret}</code></p>
        </>)}
        {(verified || enrol) && (<>
          <label className="field"><span className="label">6-digit code</span>
            <input className="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" required placeholder="000000" value={code} onChange={(e) => setCode(e.target.value)} /></label>
          <button className="primary" disabled={busy}>Confirm</button>
        </>)}
        <ErrorNote message={error} />
        <button type="button" className="link" onClick={auth.signOut}>Sign out</button>
      </form>
    </AuthFrame>
  );
}
