import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { del, get, post, put } from "../api";
import { useBiz } from "../ctx";
import { ErrorNote, Loading, useAction, useLoad, when } from "../ui";
import { TeamAvatar, type Look } from "./TeamAvatar";

// "Your team" (internally the chief of staff): helpers who work in the background and report to the owner.

const STATUS: Record<string, string> = { running: "Working on it…", done: "", failed: "Couldn't finish", skipped: "Skipped" };

// Who on "Your team" does what. The roles explain it: underneath, the office manager is the chief_of_staff agent
// and the others are the researcher agent, each asked as that role. Scheduled jobs ("duties") run on their own;
// "asks" are one-off requests the owner types in.
type Duty = { kind: string; label: string; addLabel: string };
type AskDef = { kind: string; field: "question" | "items" | "need" | "notes" | "photos"; role?: string; title: string; example: string; placeholder: string; after?: string };
// Each role is also a person: a first name, a face and a line in their own voice. The role name stays the main label
// everywhere ("ask your marketing assistant"); the first name is the friendly touch. The names and faces are placeholders to refine.
type MemberDef = { key: string; name: string; who: string; says: string; look: Look; line: string; duties: Duty[]; asks: AskDef[] };
const TEAM: MemberDef[] = [
  { key: "office", name: "Office manager", who: "Priya", says: "Every morning I'll tell you what came in overnight and what needs you first.", look: { bg: "#E3F1EB", skin: "#B9784F", hair: "#2B1B14", shirt: "#1F7A5C", style: "bun", glasses: true }, line: "Gives you a morning update: what came in overnight, what needs you today, your diary in a sensible order and anything due for renewal.",
    duties: [{ kind: "morning_brief", label: "Morning update, every day at 6am", addLabel: "Start my morning updates" }],
    asks: [{ kind: "quote_from_notes", field: "notes", title: "Turn notes into a quote", example: "Paste or type your notes from a visit or call, e.g. “Kitchen floor approx 4x3m, lift old vinyl, LVT, client wants oak look, needs doing before 20th”.", placeholder: "Your notes", after: "You get a draft quote from your price list to check and send yourself. Your notes are deleted once it's written." }] },
  { key: "marketing", name: "Marketing assistant", who: "Sam", says: "I keep an eye on your competitors and reviews, and bring you ideas for the month ahead.", look: { bg: "#FBEADB", skin: "#F2C9A5", hair: "#B5562A", shirt: "#D9735B", style: "curly" }, line: "Keeps tabs on your competitors and your reviews, brings ideas for the month ahead, and answers your marketing questions.",
    duties: [
      { kind: "google_reviews", label: "Reply to Google reviews", addLabel: "" },
      { kind: "competitor_watch", label: "Keeps tabs on your competitors, every Monday", addLabel: "Keep tabs on my competitors" },
      { kind: "reviews", label: "Checks your reviews, every Monday", addLabel: "Check my reviews each week" },
      { kind: "seasonal_ideas", label: "Ideas for the month ahead, on the 1st", addLabel: "Send me ideas each month" },
    ],
    asks: [{ kind: "social_posts", field: "photos", title: "Posts from your job photos", example: "Add up to 3 photos of a finished job and a line about it.", placeholder: "A line about the job (optional), e.g. “New oak floor in a kitchen, done in two days”", after: "You get posts for Facebook, Instagram and Google to copy. Your photos are deleted once the posts are written." },
      { kind: "research", field: "question", role: "marketing", title: "Ask your marketing assistant", example: "For example: “What are other salons in Bristol offering for Christmas?”", placeholder: "Your question" }] },
  { key: "sales", name: "Salesperson", who: "Marcus", says: "I'll bring back customers who've gone quiet and see what others are charging.", look: { bg: "#E2ECF8", skin: "#8A5A3C", hair: "#1A1411", shirt: "#234A7A", style: "short" }, line: "Brings back repeat work, finds new work nearby, checks how your prices compare, and answers your questions about pricing.",
    duties: [
      { kind: "rebooking", label: "Rebooking reminders", addLabel: "" },
      { kind: "win_back", label: "Win back quiet customers", addLabel: "" },
      { kind: "find_work", label: "Finds new work nearby, every Monday", addLabel: "Look for new work each week" },
      { kind: "price_check", label: "Checks your prices, on the 1st", addLabel: "Check my prices each month" },
    ],
    asks: [{ kind: "research", field: "question", role: "sales", title: "Ask your salesperson about pricing", example: "For example: “What do plumbers in BS7 charge for a boiler service?”", placeholder: "Your question" }] },
  { key: "bookkeeper", name: "Bookkeeper", who: "Elsie", says: "I chase unpaid invoices politely and give you a money summary every Monday.", look: { bg: "#EFE7F3", skin: "#F6D6BC", hair: "#B9B5B0", shirt: "#8B5E83", style: "bob", glasses: true }, line: "Chases unpaid invoices politely and gives you a weekly money summary, from Xero, FreeAgent or QuickBooks.",
    duties: [
      { kind: "invoice_chasing", label: "Chase unpaid invoices", addLabel: "" },
      { kind: "money_summary", label: "Weekly money summary, every Monday", addLabel: "Send me a weekly money summary" },
    ], asks: [] },
  { key: "buyer", name: "Buyer", who: "Dev", says: "Tell me what you need and I'll hunt down the best price and stock.", look: { bg: "#E8ECE9", skin: "#E0A87C", hair: "#234A7A", shirt: "#E9A94B", style: "cap" }, line: "Finds the best price and stock for the materials you need.", duties: [],
    asks: [{ kind: "buying", field: "items", title: "What do you need?", example: "One item per line, e.g. “10 x 15mm copper elbows”.", placeholder: "Your list" }] },
  { key: "recruiter", name: "Recruiter", who: "Amara", says: "Need an extra pair of hands? I'll write the advert and find where to post it.", look: { bg: "#FDF0E0", skin: "#6B4430", hair: "#1A1411", shirt: "#0F2A24", style: "long" }, line: "Writes an advert when you need help, and finds where to post it and what people charge.", duties: [],
    asks: [{ kind: "hiring", field: "need", title: "Who do you need?", example: "For example: “A labourer for Saturdays in north Bristol”.", placeholder: "Who you need" }] },
  { key: "funding", name: "Funding finder", who: "Joan", says: "I look for grants and schemes you might qualify for, so nothing slips past you.", look: { bg: "#E3F1EB", skin: "#F2C9A5", hair: "#9A9A9A", shirt: "#8FD6B4", style: "short", glasses: true }, line: "Looks for grants, schemes and support you might qualify for.",
    duties: [{ kind: "funding", label: "Grants and funding, on the 1st", addLabel: "Look for funding each month" }], asks: [] },
];
const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
const KIND_MEMBER: Record<string, string> = Object.fromEntries(TEAM.flatMap((m) => [...m.duties.map((d) => [d.kind, m.key]), ...m.asks.filter((a) => a.kind !== "research").map((a) => [a.kind, m.key])]));
export const memberOf = (kind: string, role?: string | null) =>
  TEAM.find((m) => m.key === (kind === "research" ? (role === "sales" ? "sales" : "marketing") : KIND_MEMBER[kind] ?? "marketing"))!;

export function ChiefOfStaff() {
  const { id, canManage } = useBiz();
  const d = useLoad(() => get(`/businesses/${id}/cos`), [id]);
  if (d.error) return <ErrorNote message={d.error} />;
  if (!d.data) return <Loading />;
  const { enabled, jobs, reports, budget } = d.data;
  const brief = reports.find((r: any) => r.kind === "morning_brief" && r.status === "done");
  const job = (k: string) => jobs.find((j: any) => j.kind === k);
  const can = enabled && canManage;
  const names: Record<string, string> = d.data.names ?? {};
  const nameOf = (m: MemberDef) => names[m.key] || m.who;
  const activity = (m: MemberDef) => {
    const last = reports.find((r: any) => r.status === "done" && memberOf(r.kind, r.role).key === m.key);
    if (last) return `${nameOf(m)} last sent “${last.title}” · ${when(last.created_at)}`;
    const next = jobs.filter((j: any) => j.enabled && j.next_run_at && memberOf(j.kind, j.brief?.role).key === m.key).map((j: any) => j.next_run_at).sort()[0];
    if (next) return `Next check-in: ${when(next)}`;
    return m.duties.length ? "Hasn't started yet" : "Waiting for your first request";
  };
  const unread = reports.filter((r: any) => !r.read_at && r.status === "done").length;
  const working = reports.filter((r: any) => r.status === "running").length;
  const onDuty = (key: string) => jobs.some((j: any) => j.enabled && memberOf(j.kind, j.brief?.role).key === key);
  return (
    <section className="cos">
      <header className="chead"><span className="mono">Works for you</span><h1>Your team</h1></header>
      <div className="cos-hello">
        <TeamAvatar id="office" look={TEAM[0].look} size={48} label={`${nameOf(TEAM[0])}, your office manager`} />
        <p><strong>{greeting()}, it's {nameOf(TEAM[0])}.</strong> {unread
          ? `${unread} new ${unread === 1 ? "report" : "reports"} from your team ${unread === 1 ? "is" : "are"} waiting for you.`
          : "Nothing new from your team just now. We're on it."}{working ? ` ${working} ${working === 1 ? "is" : "are"} working on something right now.` : ""}{brief ? ` Today: ${brief.summary}` : ""}</p>
      </div>
      <p className="lead-small">Think of them as your invisible workforce: they work quietly in the background while you get on with the job, and report back to you. Anything that would go to a customer waits for your OK, unless you've chosen to let that kind go automatically.</p>
      {!enabled && <p className="note">The HeyWorkBot admins switch your team on for your business.</p>}
      {enabled && can && <AskTeam id={id} nameOf={nameOf} onDone={d.reload} />}

      <ul className="crew" aria-label="Your team">
        {TEAM.map((m) => (
          <li key={m.key}>
            <button className="crew-one" onClick={() => document.getElementById(`team-${m.key}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
              <TeamAvatar id={m.key} look={m.look} size={52} label={`${nameOf(m)}, your ${m.name.toLowerCase()}`} />
              <strong>{nameOf(m)}</strong><span className="muted small">{m.name}</span>
              <span className={`dot ${onDuty(m.key) ? "on" : ""}`} aria-label={onDuty(m.key) ? "On duty" : "Not started"} />
            </button>
          </li>
        ))}
      </ul>

      {TEAM.map((m) => {
        const recent = reports.filter((r: any) => memberOf(r.kind, r.role).key === m.key && r.kind !== "morning_brief").slice(0, 3);
        return (
          <article key={m.key} id={`team-${m.key}`} className="ccard member">
            <header className="member-head">
              <TeamAvatar id={m.key} look={m.look} size={64} label={`${nameOf(m)}, your ${m.name.toLowerCase()}`} />
              <div>
                <h2>{nameOf(m)} <span className="muted">· {m.name}</span>{can && <Rename id={id} m={m} names={names} onDone={d.reload} />}</h2>
                <p className="says">“{m.says}”</p>
                <p className="small muted">{m.line}</p>
                <p className="small activity">{activity(m)}</p>
              </div>
              <span className={`tag ${onDuty(m.key) ? "green" : "grey"}`}>{m.duties.length ? (onDuty(m.key) ? "On duty" : "Not started") : "Here when you need me"}</span>
            </header>
            {m.key === "office" && (brief ? <BriefCard id={id} r={brief} /> : <p className="small muted">No morning update yet.</p>)}
            {m.key === "office" && <Renewals id={id} can={can} />}
            {m.key === "bookkeeper" && (d.data.accounting
              ? <p className="small muted">Reading {d.data.accounting.label} (read-only).</p>
              : <p className="note small">Connect Xero, FreeAgent or QuickBooks in <Link to={`/b/${id}/connections`}>Connections</Link> first.</p>)}
            {m.duties.map((x) => x.kind === "competitor_watch"
              ? <Competitors key={x.kind} id={id} j={job(x.kind)} can={can} onDone={d.reload} />
              : x.kind in DUTY_CATEGORY
                ? <CustomerDuty key={x.kind} id={id} kind={x.kind as CustomerKind} j={job(x.kind)}
                    can={can && (x.kind !== "invoice_chasing" || !!d.data.accounting) && (x.kind !== "google_reviews" || !!d.data.googleBusiness)}
                    auto={d.data.automation?.[DUTY_CATEGORY[x.kind]]} status={d.data.status} onDone={d.reload}
                    connect={x.kind === "google_reviews" && !d.data.googleBusiness ? "Connect your Google Business Profile in Connections first." : undefined} />
              : <DutyRow key={x.kind} id={id} j={job(x.kind)} can={can} label={x.label} add={{ kind: x.kind }} addLabel={x.addLabel} onDone={d.reload} />)}
            {can && m.asks.map((a) => a.field === "photos" ? <PhotoAsk key={a.title} id={id} def={a} onDone={d.reload} /> : <Ask key={a.title} id={id} def={a} onDone={d.reload} />)}
            <Recent id={id} list={recent} />
          </article>
        );
      })}

      <h2 className="clabel">Everything your team has sent you</h2>
      {!reports.length ? <p className="muted">Reports appear here each time someone on your team finishes one.</p> : (
        <ul className="crows cos-reports">
          {reports.map((r: any) => (
            <li key={r.id}>
              <Link to={`/b/${id}/staff/${r.id}`}>
                <span className="ctime">{when(r.created_at)}</span>
                <span className="ctext"><span className="muted small">{memberOf(r.kind, r.role).name}</span><strong>{r.title}</strong>
                  <span className="muted small cwhy">{r.status === "done" ? r.summary : `${STATUS[r.status]}${r.error ? `: ${r.error}` : ""}`}</span></span>
                {!r.read_at && r.status === "done" && <span className="tag assistant">New</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small">Looking things up online uses web searches: {budget.used} of {budget.cap} used this month. When they run out, online checks pause until next month; the morning update carries on.</p>
    </section>
  );
}

/** Lets the owner give a team member a name of their own. An empty name goes back to the default. */
function Rename({ id, m, names, onDone }: { id: string; m: MemberDef; names: Record<string, string>; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(names[m.key] ?? "");
  const a = useAction();
  if (!open) return <button className="link small rename" onClick={() => { setV(names[m.key] ?? ""); setOpen(true); }}>Rename</button>;
  return (
    <span className="rename-form">
      <input aria-label={`A name for your ${m.name.toLowerCase()}`} maxLength={20} value={v} placeholder={m.who} onChange={(e) => setV(e.target.value)} />
      <button className="primary" disabled={a.busy} onClick={() => a.run(async () => { await put(`/businesses/${id}/cos/team-names`, { names: { ...names, [m.key]: v.trim() } }); setOpen(false); onDone(); })}>Save</button>
      <button className="link" onClick={() => setOpen(false)}>Cancel</button>
      <ErrorNote message={a.error} />
    </span>
  );
}

/** A regular job: shows when it next runs, with Run now / Pause, or a button to start it. */
function DutyRow({ id, j, can, label, add, addLabel, onDone }: { id: string; j?: any; can: boolean; label: string; add: any; addLabel: string; onDone: () => void }) {
  if (!j) return can ? <AddButton id={id} body={add} label={addLabel} onDone={onDone} /> : null;
  return <JobRow id={id} j={j} label={label} canManage={can} onDone={onDone} />;
}

function Competitors({ id, j, can, onDone }: { id: string; j?: any; can: boolean; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  if (j) return <JobRow id={id} j={j} label="Keeps tabs on your competitors, every Monday" canManage={can} onDone={onDone} />;
  if (!can) return null;
  return open ? <AddCompetitors id={id} onDone={() => { setOpen(false); onDone(); }} /> : <button onClick={() => setOpen(true)}>Keep tabs on my competitors</button>;
}

function Recent({ id, list }: { id: string; list: any[] }) {
  if (!list.length) return null;
  return (
    <ul className="cos-recent small">
      {list.map((r) => <li key={r.id}><Link to={`/b/${id}/staff/${r.id}`}>{r.title}</Link>{r.status !== "done" && <span className="muted"> · {STATUS[r.status]}</span>}</li>)}
    </ul>
  );
}

function BriefCard({ id, r }: { id: string; r: any }) {
  const [done, setDone] = useState(false);
  const full = useLoad(() => get(`/businesses/${id}/cos/reports/${r.id}`), [r.id]);
  const b = full.data?.body;
  return (
    <div className="ccard cos-brief">
      <span className="mono">Morning update · {when(r.created_at)}</span>
      <h2>{r.summary}</h2>
      {b?.today?.length > 0 && (<><h3 className="small">Your day</h3><ul className="cos-day">{b.today.map((x: string, i: number) => <li key={i} className="small">{x}</li>)}</ul></>)}
      {b?.priorities?.length > 0 && (
        <ol>{b.priorities.map((p: any, i: number) => <li key={i}><strong>{p.text}</strong>{p.why && <span className="muted small"> {p.why}</span>}</li>)}</ol>
      )}
      {b?.fromTheTeam?.length > 0 && (<><h3 className="small">From the rest of your team</h3><ul>{b.fromTheTeam.map((x: string, i: number) => <li key={i} className="small">{x}</li>)}</ul></>)}
      {!done && b?.suggestions?.length > 0 && (<><h3 className="small">Things I could take on</h3>{b.suggestions.map((s: any) => (
        <div key={s.kind} className="small"><p>{s.why}</p><AddButton id={id} body={{ kind: s.kind, brief: {} }} label="Switch on" onDone={() => setDone(true)} /></div>
      ))}<p className="muted small">Nothing starts until you press the button.</p></>)}
      {b?.goals?.length > 0 && (<><h3 className="small">Goals</h3><ul>{b.goals.map((x: string, i: number) => <li key={i} className="small">{x}</li>)}</ul></>)}
    </div>
  );
}

/** One box for any question: a router suggests who should take it, and code only accepts "marketing" or "sales". */
function AskTeam({ id, nameOf, onDone }: { id: string; nameOf: (m: MemberDef) => string; onDone: () => void }) {
  const [q, setQ] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [choose, setChoose] = useState(false);
  const a = useAction();
  const who = (key: string) => TEAM.find((m) => m.key === key)!;
  const send = async (role: "marketing" | "sales") => {
    await post(`/businesses/${id}/cos/jobs`, { kind: "research", brief: { question: q.trim(), role } });
    setSentTo(role); setChoose(false); setQ(""); onDone();
  };
  return (
    <div className="cos-ask">
      <h3>Ask your team</h3>
      <p className="small muted">Type any question. We'll send it to the right person; if it isn't clear, you choose.</p>
      <textarea rows={2} value={q} onChange={(e) => { setQ(e.target.value); setSentTo(null); setChoose(false); }} placeholder="Your question" aria-label="Ask your team" />
      <button className="primary" disabled={a.busy || q.trim().length < 3} onClick={() => a.run(async () => {
        const r = await post(`/businesses/${id}/cos/ask`, { question: q.trim() });
        if (r.member === "marketing" || r.member === "sales") await send(r.member); else setChoose(true);
      })}>{a.busy ? "Sending…" : "Ask"}</button>
      {choose && (<p className="small">Who is this for? {" "}
        <button className="primary" disabled={a.busy} onClick={() => a.run(() => send("marketing"))}>Ask your marketing assistant</button>{" "}
        <button className="primary" disabled={a.busy} onClick={() => a.run(() => send("sales"))}>Ask your salesperson</button></p>)}
      {sentTo && <p className="note good small" role="status">Sent to your {who(sentTo).name.toLowerCase()}, {nameOf(who(sentTo))}. The answer will appear here in a few minutes.</p>}
      <ErrorNote message={a.error} />
    </div>
  );
}

function Ask({ id, def, onDone }: { id: string; def: AskDef; onDone: () => void }) {
  const [q, setQ] = useState("");
  const a = useAction();
  const [sent, setSent] = useState(false);
  return (
    <div className="cos-ask">
      <h3>{def.title}</h3>
      <p className="small muted">{def.example} {def.after ?? "The answer comes back with links to where it was found, usually within a few minutes."}</p>
      <textarea rows={def.field === "items" || def.field === "notes" ? 4 : 2} value={q} onChange={(e) => { setQ(e.target.value); setSent(false); }} placeholder={def.placeholder} aria-label={def.title} />
      <button className="primary" disabled={a.busy || q.trim().length < 3} onClick={() => a.run(async () => {
        await post(`/businesses/${id}/cos/jobs`, { kind: def.kind, brief: { [def.field]: q.trim(), ...(def.role ? { role: def.role } : {}) } }); setQ(""); setSent(true); onDone();
      })}>{a.busy ? "Sending…" : "Ask"}</button>
      {sent && <p className="note good small" role="status">On it. The answer will appear here in a few minutes.</p>}
      <ErrorNote message={a.error} />
    </div>
  );
}

function AddButton({ id, body, label, onDone }: { id: string; body: any; label: string; onDone: () => void }) {
  const a = useAction();
  return (<>
    <button className="primary" disabled={a.busy} onClick={() => a.run(async () => { await post(`/businesses/${id}/cos/jobs`, body); onDone(); })}>{label}</button>
    <ErrorNote message={a.error} />
  </>);
}

function AddCompetitors({ id, onDone }: { id: string; onDone: () => void }) {
  const [rows, setRows] = useState([{ name: "", website: "" }]);
  const a = useAction();
  const save = () => a.run(async () => {
    const competitors = rows.filter((r) => r.name.trim()).map((r) => ({ name: r.name.trim(), website: r.website.trim() || undefined }));
    await post(`/businesses/${id}/cos/jobs`, { kind: "competitor_watch", brief: { competitors } });
    onDone();
  });
  return (
    <div className="cos-comps">
      <p className="small">Which competitors? Up to 10. Adding their website helps your marketing assistant find the right business.</p>
      {rows.map((r, i) => (
        <div key={i} className="cos-comp">
          <input aria-label="Competitor name" placeholder="Name" value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
          <input aria-label="Website" placeholder="https://… (optional)" value={r.website} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, website: e.target.value } : x)))} />
        </div>
      ))}
      {rows.length < 10 && <button className="link" onClick={() => setRows([...rows, { name: "", website: "" }])}>Add another</button>}
      <div><button className="primary" disabled={a.busy || !rows.some((r) => r.name.trim())} onClick={save}>{a.busy ? "Adding…" : "Start keeping tabs"}</button></div>
      <ErrorNote message={a.error} />
    </div>
  );
}

function JobRow({ id, j, label, canManage, onDone }: { id: string; j: any; label: string; canManage: boolean; onDone: () => void }) {
  const a = useAction();
  const [msg, setMsg] = useState("");
  const who = j.kind === "competitor_watch" ? (j.brief.competitors ?? []).map((c: any) => c.name).join(", ") : "";
  return (
    <div className="ccard cos-job">
      <div className="row-top">
        <div>
          <strong>{label}</strong>{!j.enabled && <span className="muted small"> · paused</span>}
          {who && <div className="small">{who}</div>}
          {j.enabled && j.next_run_at && <div className="muted small">Next: {when(j.next_run_at)}</div>}
        </div>
        {canManage && (
          <div className="cos-actions">
            <button disabled={a.busy} onClick={() => a.run(async () => { const r = await post(`/businesses/${id}/cos/jobs/${j.id}/run`); setMsg(r.message); })}>Run now</button>
            {j.schedule !== "once" && <button className="link" disabled={a.busy} onClick={() => a.run(async () => { await put(`/businesses/${id}/cos/jobs/${j.id}`, { enabled: !j.enabled }); onDone(); })}>{j.enabled ? "Pause" : "Resume"}</button>}
            <button className="link" disabled={a.busy} onClick={() => a.run(async () => { await del(`/businesses/${id}/cos/jobs/${j.id}`); onDone(); })}>Remove</button>
          </div>
        )}
      </div>
      {msg && <p className="note good small" role="status">{msg}</p>}
      <ErrorNote message={a.error} />
    </div>
  );
}

/** One report: findings with their sources, and suggestions for the owner to act on themselves. */
export function CosReport() {
  const { id } = useBiz();
  const { rid } = useParams();
  const d = useLoad(() => get(`/businesses/${id}/cos/reports/${rid}`), [id, rid]);
  const [copied, setCopied] = useState<number | null>(null);
  const team = useLoad(() => get(`/businesses/${id}/cos`), [id]);
  const names: Record<string, string> = team.data?.names ?? {};
  if (d.error) return <ErrorNote message={d.error} />;
  if (!d.data) return <Loading />;
  const r = d.data, b = r.body ?? {};
  return (
    <section className="cos">
      <p><Link to={`/b/${id}/staff`}>← Your team</Link></p>
      <header className="chead"><span className="mono report-from"><TeamAvatar id={memberOf(r.kind, r.role).key} look={memberOf(r.kind, r.role).look} size={28} label={names[memberOf(r.kind, r.role).key] || memberOf(r.kind, r.role).who} />From {names[memberOf(r.kind, r.role).key] || memberOf(r.kind, r.role).who}, your {memberOf(r.kind, r.role).name.toLowerCase()} · {when(r.created_at)}</span><h1>{r.title}</h1></header>
      {r.status !== "done" ? <p className="note">{STATUS[r.status]}{r.error ? `: ${r.error}` : ""}</p> : r.kind === "morning_brief" ? <BriefCard id={id} r={r} /> : r.kind === "quote_from_notes" ? <Quote b={b} /> : r.kind === "social_posts" ? <Posts b={b} /> : (<>
        <p className="lead-small">{r.summary}</p>
        {(b.findings ?? []).map((f: any, i: number) => (
          <article key={i} className="ccard cos-finding">
            <div className="row-top"><strong>{f.about ? `${f.about}: ` : ""}{f.headline}</strong>{f.isNew && <span className="tag assistant">New</span>}</div>
            <p className="small">{f.detail}</p>
            <p className="small muted">Where it found this: {f.sources.map((u: string, k: number) => <a key={k} href={u} target="_blank" rel="noopener noreferrer nofollow">{host(u)}</a>).reduce((acc: any[], el: any, k: number) => (k ? [...acc, ", ", el] : [el]), [])}</p>
          </article>
        ))}
        {!!b.suggestions?.length && (<>
          <h2 className="clabel">Suggestions</h2>
          {b.suggestions.map((s: any, i: number) => (
            <div key={i} className="ccard">
              <p>{s.text}</p>
              <button className="link" onClick={async () => { await navigator.clipboard.writeText(s.text); setCopied(i); }}>{copied === i ? "Copied" : "Copy"}</button>
            </div>
          ))}
          <p className="muted small">Nothing is posted for you: copy a suggestion if you'd like to use it.</p>
        </>)}
        {!!b.searched?.length && <details className="small"><summary>What WorkBot searched for</summary><ul>{b.searched.map((q: string, i: number) => <li key={i}>{q}</li>)}</ul></details>}
        <p className="muted small">{r.searches} web searches. Check anything important at the link before acting on it.</p>
      </>)}
    </section>
  );
}

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

const money = (n: number | null | undefined) => (typeof n === "number" ? `£${n.toFixed(2)}` : "To price");

/** A draft quote: lines, total (added up by code), assumptions, and what the owner needs to check. */
function Quote({ b }: { b: any }) {
  const [copied, setCopied] = useState(false);
  const text = [...(b.lines ?? []).map((l: any) => `${l.item}${l.quantity ? ` (${l.quantity})` : ""}: ${money(l.price)}`), b.total != null ? `Total: ${money(b.total)}` : ""].filter(Boolean).join("\n");
  return (<>
    <p className="lead-small">{b.summary}</p>
    <div className="ccard">
      <table className="table"><tbody>
        {(b.lines ?? []).map((l: any, i: number) => <tr key={i}><td>{l.item}</td><td className="muted">{l.quantity}</td><td>{money(l.price)}</td></tr>)}
        <tr><td><strong>Total</strong></td><td /><td><strong>{b.total != null ? money(b.total) : "Fill in the missing prices"}</strong></td></tr>
      </tbody></table>
      <button className="link" onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); }}>{copied ? "Copied" : "Copy the lines"}</button>
    </div>
    {!!b.questions?.length && (<><h2 className="clabel">Check before you send</h2><ul>{b.questions.map((q: string, i: number) => <li key={i}>{q}</li>)}</ul></>)}
    {!!b.assumptions?.length && (<><h2 className="clabel">Assumed</h2><ul className="small">{b.assumptions.map((q: string, i: number) => <li key={i}>{q}</li>)}</ul></>)}
    {b.customerText && <div className="ccard"><p className="small muted">A message you could send with it</p><p>{b.customerText}</p></div>}
    <p className="muted small">Nothing has been sent. Check the prices, add the customer's details, and send it from your usual quoting tool or email.</p>
  </>);
}

/** Renewals and paperwork: things with a due date the office manager reminds you about. */
function Renewals({ id, can }: { id: string; can: boolean }) {
  const d = useLoad(() => get(`/businesses/${id}/cos/renewals`), [id]);
  const [name, setName] = useState(""), [due, setDue] = useState("");
  const a = useAction();
  const list: any[] = d.data?.renewals ?? [];
  const soon = (iso: string) => (Date.parse(iso) - Date.now()) / 864e5 <= 30;
  return (
    <div className="cos-ask">
      <h3>Renewals and paperwork</h3>
      <p className="small muted">Insurance, registrations, certificates, van MOT: add the date once and you'll be reminded in your morning update a month before.</p>
      {list.length > 0 && (
        <ul className="cos-renewals">
          {list.map((r) => (
            <li key={r.id}><span>{r.name}</span><span className={soon(r.due_on) ? "tag warn" : "muted small"}>{new Date(r.due_on + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
              {can && <button className="link" disabled={a.busy} onClick={() => a.run(async () => { await del(`/businesses/${id}/cos/renewals/${r.id}`); d.reload(); })}>Remove</button>}</li>
          ))}
        </ul>
      )}
      {can && (
        <div className="cos-comp">
          <input aria-label="What needs renewing" placeholder="e.g. Public liability insurance" value={name} onChange={(e) => setName(e.target.value)} />
          <input aria-label="Due date" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </div>
      )}
      {can && <button disabled={a.busy || name.trim().length < 2 || !due} onClick={() => a.run(async () => { await post(`/businesses/${id}/cos/renewals`, { name: name.trim(), dueOn: due }); setName(""); setDue(""); d.reload(); })}>Add</button>}
      <ErrorNote message={a.error} />
    </div>
  );
}

/**
 * Jobs that write to customers. The owner picks when (weeks after the last appointment, or months of quiet) and
 * whether each message waits for their OK or goes automatically (with spot checks), the same choice as everywhere else.
 */
type CustomerKind = "rebooking" | "win_back" | "invoice_chasing" | "google_reviews";
const DUTY_CATEGORY: Record<string, string> = { rebooking: "rebooking_reminder", win_back: "win_back", invoice_chasing: "invoice_reminder", google_reviews: "review_reply" };
const DUTY_TEXT: Record<CustomerKind, { title: string; what: string; start?: string; running?: string; autoLine?: string }> = {
  invoice_chasing: { title: "Chase unpaid invoices", what: "Invoices 7, 14 and 30 days overdue get a polite reminder by email, once at each stage. Customers who've opted out are left for you.", start: "Start chasing", running: "Checks every morning" },
  google_reviews: { title: "Reply to Google reviews", what: "New Google reviews get a suggested reply. Replies are public. Reviews of 3 stars or fewer, and anything awkward, always come to you.", start: "Start replying", running: "Checks every morning",
    autoLine: "Replies to 4 and 5 star reviews post without asking. Every so often one still comes to you as a spot check." },
  rebooking: { title: "Rebooking reminders", what: "When a customer's last appointment was a while ago and nothing's booked since, they get a friendly reminder to book the next one." },
  win_back: { title: "Win back quiet customers", what: "Customers you haven't heard from in a while get a friendly hello, once a year at most." },
};

function CustomerDuty({ id, kind, j, can, auto, status, onDone, connect }: { id: string; kind: CustomerKind; j?: any; can: boolean; auto?: string; status: string; onDone: () => void; connect?: string }) {
  const rebook = kind === "rebooking";
  const [n, setN] = useState(rebook ? 52 : 12);
  const a = useAction();
  const category = DUTY_CATEGORY[kind];
  const { title, what, start, running, autoLine } = DUTY_TEXT[kind];
  return (
    <div className="cos-ask">
      <h3>{title}</h3>
      <p className="small muted">{what}</p>
      {connect && !j && <p className="note small">{connect}</p>}
      {!j ? (can && (start ? (
        <button disabled={a.busy} onClick={() => a.run(async () => { await post(`/businesses/${id}/cos/jobs`, { kind }); onDone(); })}>{start}</button>
      ) : (
        <div className="cos-inline">
          <label className="small">{rebook ? "Remind them" : "After"} <input type="number" min={rebook ? 1 : 2} max={rebook ? 104 : 36} value={n} onChange={(e) => setN(Number(e.target.value))} /> {rebook ? "weeks after their last appointment" : "months of quiet"}</label>
          <button disabled={a.busy} onClick={() => a.run(async () => { await post(`/businesses/${id}/cos/jobs`, { kind, brief: rebook ? { afterWeeks: n } : { afterMonths: n } }); onDone(); })}>Start</button>
        </div>
      ))) : (<>
        <JobRow id={id} j={j} label={running ? running : rebook ? `Checks every Monday: ${j.brief.afterWeeks ?? 52} weeks after the last appointment` : `Checks on the 1st: after ${j.brief.afterMonths ?? 12} months of quiet`} canManage={can} onDone={onDone} />
        <div className="modes two" role="radiogroup" aria-label={`${title}: ask first or send automatically`}>
          {[["ask", "Ask me first", "Each one waits in your Inbox for your OK."], ["on", "Send automatically", autoLine ?? "They go without asking. Every so often one still comes to you as a spot check."]].map(([v, l, line]) => {
            const current = (auto === "on") === (v === "on");
            return (
              <button key={v} role="radio" aria-checked={current} className={`mode ${current ? "current" : ""}`} disabled={!can || a.busy || current}
                onClick={() => a.run(async () => { await put(`/businesses/${id}/automations/${category}`, { on: v === "on" }); onDone(); })}>
                <strong>{l}</strong><span>{line}</span>
              </button>
            );
          })}
        </div>
        {status !== "active" && <p className="note small">These only go out while WorkBot is on. Right now it's {status === "watching" ? "in watch mode" : status}.</p>}
      </>)}
      <ErrorNote message={a.error} />
    </div>
  );
}

/** Photos of a finished job (shrunk in the browser first) and an optional line about it. */
function PhotoAsk({ id, def, onDone }: { id: string; def: AskDef; onDone: () => void }) {
  const [photos, setPhotos] = useState<{ mediaType: string; data: string; preview: string }[]>([]);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  const a = useAction();
  const add = (files: FileList | null) => a.run(async () => {
    const next = [...photos];
    for (const f of Array.from(files ?? []).slice(0, 3 - photos.length)) next.push(await shrink(f));
    setPhotos(next); setSent(false);
  });
  return (
    <div className="cos-ask">
      <h3>{def.title}</h3>
      <p className="small muted">{def.example} {def.after}</p>
      <p className="small muted">Before you post, check the photos don't show a house number, a car registration or anyone's face. Your marketing assistant will point out anything it spots.</p>
      <div className="cos-photos">
        {photos.map((p, i) => (
          <figure key={i}><img src={p.preview} alt={`Photo ${i + 1}`} /><button className="link small" onClick={() => setPhotos(photos.filter((_, k) => k !== i))}>Remove</button></figure>
        ))}
      </div>
      {photos.length < 3 && <label className="small">Add photos <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => { add(e.target.files); e.target.value = ""; }} /></label>}
      <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={def.placeholder} aria-label="A line about the job" />
      <button className="primary" disabled={a.busy || !photos.length} onClick={() => a.run(async () => {
        await post(`/businesses/${id}/cos/jobs`, { kind: def.kind, brief: { photos: photos.map(({ mediaType, data }) => ({ mediaType, data })), ...(note.trim() ? { note: note.trim() } : {}) } });
        setPhotos([]); setNote(""); setSent(true); onDone();
      })}>{a.busy ? "Sending…" : "Write my posts"}</button>
      {sent && <p className="note good small" role="status">On it. Your posts will appear here in a minute or two.</p>}
      <ErrorNote message={a.error} />
    </div>
  );
}

/** Shrinks a photo to at most 1600px on the long side, as JPEG, so it uploads quickly. */
async function shrink(file: File): Promise<{ mediaType: string; data: string; preview: string }> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL("image/jpeg", 0.82);
  return { mediaType: "image/jpeg", data: url.split(",")[1], preview: url };
}

/** Posts for each place, ready to copy. Nothing is posted for the owner. */
function Posts({ b }: { b: any }) {
  const [copied, setCopied] = useState<string>();
  const places: [string, string][] = [["facebook", "Facebook"], ["instagram", "Instagram"], ["google", "Google Business Profile"]];
  return (<>
    {!!b.privacyChecks?.length && (<div className="note"><strong>Before you post</strong><ul>{b.privacyChecks.map((c: string, i: number) => <li key={i}>{c}</li>)}</ul></div>)}
    {places.filter(([k]) => b[k]).map(([k, label]) => (
      <div key={k} className="ccard">
        <p className="small muted">{label}</p>
        <p className="pre">{b[k]}</p>
        <button className="link" onClick={async () => { await navigator.clipboard.writeText(b[k]); setCopied(k); }}>{copied === k ? "Copied" : "Copy"}</button>
      </div>
    ))}
    {b.altText && <p className="small muted">Photo description for screen readers: {b.altText}</p>}
    <p className="muted small">Nothing has been posted. Copy each one into the app and add your photos there.</p>
  </>);
}
