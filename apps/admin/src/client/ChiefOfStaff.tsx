import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { del, get, post, put } from "../api";
import { useBiz } from "../ctx";
import { ErrorNote, Loading, useAction, useLoad, when } from "../ui";

// Heads-up (internally "chief of staff"): jobs WorkBot does in the background and reports to the owner only.
// The morning summary sits at the top; below are the other jobs (competitors, questions, reviews) and their reports.

const SCHEDULE: Record<string, string> = { daily: "Every morning", weekly: "Every Monday morning", once: "Once" };
const STATUS: Record<string, string> = { running: "Working on it…", done: "", failed: "Couldn't finish", skipped: "Skipped" };

export function ChiefOfStaff() {
  const { id, canManage } = useBiz();
  const d = useLoad(() => get(`/businesses/${id}/cos`), [id]);
  if (d.error) return <ErrorNote message={d.error} />;
  if (!d.data) return <Loading />;
  const { enabled, kinds, jobs, reports, budget } = d.data;
  const brief = reports.find((r: any) => r.kind === "morning_brief" && r.status === "done");
  const hasBrief = jobs.some((j: any) => j.kind === "morning_brief");
  return (
    <section className="cos">
      <header className="chead"><span className="mono">For you, not your customers</span><h1>Heads-up</h1></header>
      <p className="lead-small">The jobs a family member might help with. WorkBot keeps tabs on things while you work: what your competitors are up to, what people say in your reviews, and anything you ask it to look up. Each morning it gives you a heads-up on what needs you today. It only ever tells you: it never contacts customers or posts anything.</p>
      {!enabled && <p className="note">The HeyWorkBot team switches Heads-up on for your business.</p>}

      {brief ? <BriefCard id={id} r={brief} /> : enabled && !hasBrief && canManage && (
        <div className="ccard"><h2>Start with a morning heads-up</h2><p className="small">{kinds.morning_brief.line}</p>
          <AddButton id={id} body={{ kind: "morning_brief" }} label="Give me a heads-up each morning" onDone={d.reload} /></div>
      )}

      {enabled && canManage && <Ask id={id} onDone={d.reload} />}

      <h2 className="clabel">What WorkBot keeps tabs on</h2>
      {!jobs.length && <p className="muted">Nothing yet.</p>}
      <div className="cos-jobs">
        {jobs.map((j: any) => <JobRow key={j.id} id={id} j={j} kinds={kinds} canManage={canManage} onDone={d.reload} />)}
      </div>
      {enabled && canManage && <AddJob id={id} kinds={kinds} have={jobs} onDone={d.reload} />}

      <h2 className="clabel">Your reports</h2>
      {!reports.length ? <p className="muted">Reports appear here each time WorkBot finishes one.</p> : (
        <ul className="crows cos-reports">
          {reports.map((r: any) => (
            <li key={r.id}>
              <Link to={`/b/${id}/staff/${r.id}`}>
                <span className="ctime">{when(r.created_at)}</span>
                <span className="ctext"><strong>{r.title}</strong>{r.status === "done" ? <span className="muted small cwhy">{r.summary}</span> : <span className="muted small cwhy">{STATUS[r.status]}{r.error ? `: ${r.error}` : ""}</span>}</span>
                {!r.read_at && r.status === "done" && <span className="tag assistant">New</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small">Looking things up online uses web searches: {budget.used} of {budget.cap} used this month. When they run out, the online checks pause until next month; your morning heads-up carries on.</p>
    </section>
  );
}

function BriefCard({ id, r }: { id: string; r: any }) {
  const full = useLoad(() => get(`/businesses/${id}/cos/reports/${r.id}`), [r.id]);
  const b = full.data?.body;
  return (
    <div className="ccard cos-brief">
      <span className="mono">Morning heads-up · {when(r.created_at)}</span>
      <h2>{r.summary}</h2>
      {b?.priorities?.length > 0 && (
        <ol>{b.priorities.map((p: any, i: number) => <li key={i}><strong>{p.text}</strong>{p.why && <span className="muted small"> {p.why}</span>}</li>)}</ol>
      )}
      {b?.fromTheTeam?.length > 0 && (<><h3 className="small">What WorkBot found</h3><ul>{b.fromTheTeam.map((x: string, i: number) => <li key={i} className="small">{x}</li>)}</ul></>)}
      {b?.goals?.length > 0 && (<><h3 className="small">Goals</h3><ul>{b.goals.map((x: string, i: number) => <li key={i} className="small">{x}</li>)}</ul></>)}
    </div>
  );
}

function Ask({ id, onDone }: { id: string; onDone: () => void }) {
  const [q, setQ] = useState("");
  const a = useAction();
  const [sent, setSent] = useState(false);
  return (
    <div className="ccard">
      <h2>Look something up for me</h2>
      <p className="small muted">For example: "What do physios in Bristol charge for a first appointment?" It searches online and answers with links to where it found things, usually within a few minutes.</p>
      <textarea rows={2} value={q} onChange={(e) => { setQ(e.target.value); setSent(false); }} placeholder="Your question" />
      <button className="primary" disabled={a.busy || q.trim().length < 5} onClick={() => a.run(async () => {
        await post(`/businesses/${id}/cos/jobs`, { kind: "research", brief: { question: q.trim() } }); setQ(""); setSent(true); onDone();
      })}>{a.busy ? "Asking…" : "Ask"}</button>
      {sent && <p className="note good small" role="status">On it. The answer will appear under Your reports.</p>}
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

function AddJob({ id, kinds, have, onDone }: { id: string; kinds: any; have: any[]; onDone: () => void }) {
  const [kind, setKind] = useState("");
  const [rows, setRows] = useState([{ name: "", website: "" }]);
  const a = useAction();
  const can = (k: string) => k !== "research" && !(k !== "competitor_watch" && have.some((j) => j.kind === k));
  const save = () => a.run(async () => {
    const competitors = rows.filter((r) => r.name.trim()).map((r) => ({ name: r.name.trim(), website: r.website.trim() || undefined }));
    await post(`/businesses/${id}/cos/jobs`, { kind, brief: kind === "competitor_watch" ? { competitors } : {} });
    setKind(""); setRows([{ name: "", website: "" }]); onDone();
  });
  return (
    <div className="ccard">
      <h2>Add something to keep tabs on</h2>
      <div className="modes">
        {Object.entries(kinds).filter(([k]) => can(k)).map(([k, v]: any) => (
          <button key={k} className={`mode ${kind === k ? "current" : ""}`} aria-pressed={kind === k} onClick={() => setKind(k)}>
            <strong>{v.name}</strong><span>{v.line}</span>
          </button>
        ))}
      </div>
      {kind === "competitor_watch" && (
        <div className="cos-comps">
          <p className="small">Which competitors? Up to 10. Adding their website helps WorkBot find the right business.</p>
          {rows.map((r, i) => (
            <div key={i} className="cos-comp">
              <input aria-label="Competitor name" placeholder="Name" value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <input aria-label="Website" placeholder="https://… (optional)" value={r.website} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, website: e.target.value } : x)))} />
            </div>
          ))}
          {rows.length < 10 && <button className="link" onClick={() => setRows([...rows, { name: "", website: "" }])}>Add another</button>}
        </div>
      )}
      {kind && <button className="primary" disabled={a.busy || (kind === "competitor_watch" && !rows.some((r) => r.name.trim()))} onClick={save}>{a.busy ? "Adding…" : "Add it"}</button>}
      <ErrorNote message={a.error} />
    </div>
  );
}

function JobRow({ id, j, kinds, canManage, onDone }: { id: string; j: any; kinds: any; canManage: boolean; onDone: () => void }) {
  const a = useAction();
  const [msg, setMsg] = useState("");
  const who = j.kind === "competitor_watch" ? (j.brief.competitors ?? []).map((c: any) => c.name).join(", ") : j.kind === "research" ? j.brief.question : "";
  return (
    <div className="ccard cos-job">
      <div className="row-top">
        <div>
          <strong>{kinds[j.kind]?.name ?? j.kind}</strong>{!j.enabled && <span className="muted small"> · {j.schedule === "once" ? "done" : "off"}</span>}
          {who && <div className="small">{who}</div>}
          <div className="muted small">{SCHEDULE[j.schedule]}{j.enabled && j.next_run_at ? ` · next ${when(j.next_run_at)}` : ""}</div>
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
      <p><Link to={`/b/${id}/staff`}>← Heads-up</Link></p>
      <header className="chead"><span className="mono">{when(r.created_at)}</span><h1>{r.title}</h1></header>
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
