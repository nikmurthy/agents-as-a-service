import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { get, post, put } from "../api";
import { useBiz } from "../ctx";
import { Icon } from "../icons";
import { ErrorNote, Loading, useAction, useLoad } from "../ui";

// Goals: what the owner wants WorkBot to help with (more revenue, fewer messages needing them, faster replies...),
// with this month's figure worked out from what's on record.

const fmt = (g: any, v: number | null) => v == null ? "–" : g.kind === "revenue" ? `£${Math.round(v).toLocaleString("en-GB")}`
  : g.kind === "win_quotes" ? `${v}%` : g.kind === "faster_replies" ? (v >= 120 ? `${Math.round(v / 60)} h` : `${v} min`) : v.toLocaleString("en-GB");

export function Goals() {
  const { id, canManage } = useBiz();
  const d = useLoad(() => get(`/businesses/${id}/goals`), [id]);
  const [adding, setAdding] = useState(false);
  if (d.error) return <ErrorNote message={d.error} />;
  if (!d.data) return <Loading />;
  const { goals, kinds } = d.data;
  return (
    <section className="goals">
      <Link to={`/b/${id}/setup`} className="cback"><Icon name="back" size={18} />Set-up</Link>
      <header className="chead"><span className="mono">What you're aiming for</span><h1>Goals</h1></header>
      <p className="muted">Tell WorkBot what you want to get out of it. Each goal shows how this month is going, worked out from what's on record.</p>

      {!goals.length && <div className="ccard"><p className="m0">No goals yet. Most people start with one: more revenue, or fewer messages that need them.</p></div>}
      {goals.map((g: any) => <GoalCard key={g.id} g={g} bizId={id} canManage={canManage} onChange={d.reload} />)}

      {canManage && (adding
        ? <GoalForm kinds={kinds} bizId={id} onDone={() => { setAdding(false); d.reload(); }} onCancel={() => setAdding(false)} />
        : <button className="primary" onClick={() => setAdding(true)}>Add a goal</button>)}
    </section>
  );
}

function GoalCard({ g, bizId, canManage, onChange }: { g: any; bizId: string; canManage: boolean; onChange: () => void }) {
  const [editing, setEditing] = useState(false);
  const [figure, setFigure] = useState("");
  const a = useAction();
  const p = g.progress;
  const state = g.status === "achieved" ? ["Achieved", "green"] : p.onTrack == null ? ["Not enough to go on yet", "grey"] : p.onTrack ? ["On track", "green"] : ["Not there yet", "amber"];
  if (editing) return <GoalForm goal={g} bizId={bizId} onDone={() => { setEditing(false); onChange(); }} onCancel={() => setEditing(false)} />;
  return (
    <div className="ccard goal">
      <div className="goal-top">
        <div><span className="mono small">{g.kindName}</span><h2>{g.title}</h2></div>
        <span className={`tag ${state[1]}`}>{state[0]}</span>
      </div>
      <p className="goal-figure"><strong>{fmt(g, p.value)}</strong> <span className="muted">{g.better === "down" ? "aiming for no more than" : "of"} {fmt(g, g.target)}{g.unit ? ` · ${g.unit}` : ""}</span></p>
      {p.pct != null && <div className="goal-bar" role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${g.title}: ${p.pct}%`}><span style={{ width: `${p.pct}%` }} /></div>}
      {p.context && <p className="muted small">{p.context}{p.estimated ? " An estimate." : ""}</p>}
      <p className="muted small">How it's measured: {g.measure}{g.due_on ? ` Aiming to get there by ${new Date(g.due_on).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.` : ""}</p>
      {g.notes && <p className="small">{g.notes}</p>}
      <ErrorNote message={a.error} />
      {canManage && (
        <div className="buttons">
          {(g.kind === "revenue" || g.kind === "custom") && (
            <form className="inline" onSubmit={(e) => { e.preventDefault(); a.run(async () => { await put(`/businesses/${bizId}/goals/${g.id}`, { manual_value: Number(figure) }); setFigure(""); onChange(); }); }}>
              <label className="sr-only" htmlFor={`fig-${g.id}`}>This month's figure</label>
              <input id={`fig-${g.id}`} inputMode="decimal" placeholder="This month's figure" value={figure} onChange={(e) => setFigure(e.target.value.replace(/[^\d.]/g, ""))} />
              <button disabled={a.busy || !figure}>Save figure</button>
            </form>
          )}
          <button onClick={() => setEditing(true)}>Change</button>
          {g.status !== "achieved" && <button disabled={a.busy} onClick={() => a.run(async () => { await put(`/businesses/${bizId}/goals/${g.id}`, { status: "achieved" }); onChange(); })}>Mark achieved</button>}
          <button className="link" disabled={a.busy} onClick={() => a.run(async () => { await put(`/businesses/${bizId}/goals/${g.id}`, { status: "archived" }); onChange(); })}>Archive</button>
        </div>
      )}
    </div>
  );
}

function GoalForm({ kinds, goal, bizId, onDone, onCancel }: { kinds?: any[]; goal?: any; bizId: string; onDone: () => void; onCancel: () => void }) {
  const [kind, setKind] = useState<string>(goal?.kind ?? "revenue");
  const k = kinds?.find((x) => x.id === kind);
  const [title, setTitle] = useState<string>(goal?.title ?? k?.name ?? "");
  const [target, setTarget] = useState<string>(goal ? String(goal.target) : "");
  const [jobValue, setJobValue] = useState<string>(goal?.job_value != null ? String(goal.job_value) : "");
  const [due, setDue] = useState<string>(goal?.due_on?.slice(0, 10) ?? "");
  const [notes, setNotes] = useState<string>(goal?.notes ?? "");
  const a = useAction();
  const unit = goal ? goal.unit : k?.unit;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body: any = { title, target: Number(target), job_value: jobValue ? Number(jobValue) : null, due_on: due || null, notes: notes || null };
    a.run(async () => { goal ? await put(`/businesses/${bizId}/goals/${goal.id}`, body) : await post(`/businesses/${bizId}/goals`, { ...body, kind }); onDone(); });
  };
  return (
    <form className="ccard" onSubmit={submit}>
      <h2>{goal ? "Change this goal" : "Add a goal"}</h2>
      {!goal && (
        <div className="chips" role="radiogroup" aria-label="What kind of goal">
          {kinds!.map((x) => <button type="button" key={x.id} role="radio" aria-checked={kind === x.id} className={`chip ${kind === x.id ? "on" : ""}`}
            onClick={() => { setKind(x.id); if (!title || kinds!.some((y) => y.name === title)) setTitle(x.name); }}>{x.name}</button>)}
        </div>
      )}
      {!goal && k && <p className="muted small">{k.measure}</p>}
      <label className="field"><span>Name it</span><input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="field"><span>Target{unit ? ` (${unit})` : ""}</span>
        <input required inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value.replace(/[^\d.]/g, ""))} /></label>
      {kind === "revenue" && <label className="field"><span>Average value of a job (£, optional)</span>
        <input inputMode="decimal" value={jobValue} onChange={(e) => setJobValue(e.target.value.replace(/[^\d.]/g, ""))} />
        <span className="muted small">Used to estimate this month from the jobs you mark done. You can type in your real figure instead.</span></label>}
      <label className="field"><span>By when (optional)</span><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
      <label className="field"><span>Notes (optional)</span><textarea rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
      <ErrorNote message={a.error} />
      <div className="buttons">
        <button className="primary" disabled={a.busy || !title.trim() || !target}>{goal ? "Save" : "Add goal"}</button>
        <button type="button" className="link" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
