import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { del, get, post, put } from "../api";
import { useBiz } from "../ctx";
import { ErrorNote, Loading, useAction, useLoad, when } from "../ui";

// "Your team" (internally the chief of staff): helpers who work in the background and report to the owner only.

const STATUS: Record<string, string> = { running: "Working on it…", done: "", failed: "Couldn't finish", skipped: "Skipped" };

// Who on "Your team" does each job. The roles are a way to explain it: underneath, the office manager is the
// chief_of_staff agent and the other two are the researcher agent, asked as marketing or sales.
const MEMBERS = {
  office: { name: "Office manager", line: "Gives you a morning update: what came in overnight, what needs you today, your diary and your goals." },
  marketing: { name: "Marketing assistant", line: "Keeps tabs on your competitors and your reviews, and answers your marketing questions." },
  sales: { name: "Salesperson", line: "Answers your questions about pricing: what others charge, what's included, and how you compare." },
} as const;
export const memberOf = (kind: string, role?: string | null) =>
  kind === "morning_brief" ? MEMBERS.office : kind === "research" && role === "sales" ? MEMBERS.sales : MEMBERS.marketing;

export function ChiefOfStaff() {
  const { id, canManage } = useBiz();
  const d = useLoad(() => get(`/businesses/${id}/cos`), [id]);
  if (d.error) return <ErrorNote message={d.error} />;
  if (!d.data) return <Loading />;
  const { enabled, jobs, reports, budget } = d.data;
  const brief = reports.find((r: any) => r.kind === "morning_brief" && r.status === "done");
  const job = (k: string) => jobs.find((j: any) => j.kind === k);
  const asks = (role: string) => reports.filter((r: any) => r.kind === "research" && (r.role ?? "marketing") === role).slice(0, 3);
  const can = enabled && canManage;
  return (
    <section className="cos">
      <header className="chead"><span className="mono">Works for you, not your customers</span><h1>Your team</h1></header>
      <p className="lead-small">Three helpers who work in the background while you get on with the job. They only ever report to you: they never contact customers or post anything.</p>
      {!enabled && <p className="note">The HeyWorkBot team switches your team on for your business.</p>}

      <article className="ccard member">
        <header><h2>{MEMBERS.office.name}</h2><p className="small muted">{MEMBERS.office.line}</p></header>
        {brief ? <BriefCard id={id} r={brief} /> : <p className="small muted">No morning update yet.</p>}
        <Duty id={id} j={job("morning_brief")} can={can} label="Morning update, every day at 6am" add={{ kind: "morning_brief" }} addLabel="Start my morning updates" onDone={d.reload} />
      </article>

      <article className="ccard member">
        <header><h2>{MEMBERS.marketing.name}</h2><p className="small muted">{MEMBERS.marketing.line}</p></header>
        <Competitors id={id} j={job("competitor_watch")} can={can} onDone={d.reload} />
        <Duty id={id} j={job("reviews")} can={can} label="Checks your reviews, every Monday" add={{ kind: "reviews" }} addLabel="Check my reviews each week" onDone={d.reload} />
        {can && <Ask id={id} role="marketing" title="Ask your marketing assistant" example="For example: “What are other salons in Bristol offering for Christmas?”" onDone={d.reload} />}
        <Recent id={id} list={asks("marketing")} />
      </article>

      <article className="ccard member">
        <header><h2>{MEMBERS.sales.name}</h2><p className="small muted">{MEMBERS.sales.line}</p></header>
        {can && <Ask id={id} role="sales" title="Ask your salesperson about pricing" example="For example: “What do plumbers in BS7 charge for a boiler service?”" onDone={d.reload} />}
        <Recent id={id} list={asks("sales")} />
      </article>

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

/** A regular job one team member does: shows when it next runs, with Run now / Pause, or a button to start it. */
function Duty({ id, j, can, label, add, addLabel, onDone }: { id: string; j?: any; can: boolean; label: string; add: any; addLabel: string; onDone: () => void }) {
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
  const full = useLoad(() => get(`/businesses/${id}/cos/reports/${r.id}`), [r.id]);
  const b = full.data?.body;
  return (
    <div className="ccard cos-brief">
      <span className="mono">Morning update · {when(r.created_at)}</span>
      <h2>{r.summary}</h2>
      {b?.priorities?.length > 0 && (
        <ol>{b.priorities.map((p: any, i: number) => <li key={i}><strong>{p.text}</strong>{p.why && <span className="muted small"> {p.why}</span>}</li>)}</ol>
      )}
      {b?.fromTheTeam?.length > 0 && (<><h3 className="small">From the rest of your team</h3><ul>{b.fromTheTeam.map((x: string, i: number) => <li key={i} className="small">{x}</li>)}</ul></>)}
      {b?.goals?.length > 0 && (<><h3 className="small">Goals</h3><ul>{b.goals.map((x: string, i: number) => <li key={i} className="small">{x}</li>)}</ul></>)}
    </div>
  );
}

function Ask({ id, role, title, example, onDone }: { id: string; role: "marketing" | "sales"; title: string; example: string; onDone: () => void }) {
  const [q, setQ] = useState("");
  const a = useAction();
  const [sent, setSent] = useState(false);
  return (
    <div className="cos-ask">
      <h3>{title}</h3>
      <p className="small muted">{example} They look it up online and answer with links to where they found things, usually within a few minutes.</p>
      <textarea rows={2} value={q} onChange={(e) => { setQ(e.target.value); setSent(false); }} placeholder="Your question" aria-label={title} />
      <button className="primary" disabled={a.busy || q.trim().length < 5} onClick={() => a.run(async () => {
        await post(`/businesses/${id}/cos/jobs`, { kind: "research", brief: { question: q.trim(), role } }); setQ(""); setSent(true); onDone();
      })}>{a.busy ? "Asking…" : "Ask"}</button>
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
  if (d.error) return <ErrorNote message={d.error} />;
  if (!d.data) return <Loading />;
  const r = d.data, b = r.body ?? {};
  return (
    <section className="cos">
      <p><Link to={`/b/${id}/staff`}>← Your team</Link></p>
      <header className="chead"><span className="mono">From your {memberOf(r.kind, r.role).name.toLowerCase()} · {when(r.created_at)}</span><h1>{r.title}</h1></header>
      {r.status !== "done" ? <p className="note">{STATUS[r.status]}{r.error ? `: ${r.error}` : ""}</p> : r.kind === "morning_brief" ? <BriefCard id={id} r={r} /> : (<>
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
