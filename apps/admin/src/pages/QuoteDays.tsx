import { useState } from "react";
import { Card, Field } from "../ui";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

interface QuoteDaysValue {
  weekly?: number[];
  everyNthWeek?: { weeks: number; day: number; from: string }[];
  dates?: string[];
  window?: { start: string; end: string };
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** The "Quote days" card in Settings: which days the owner does measure-ups and quote visits. Saves to settings.quoteDays. */
export function QuoteDaysCard({ value, onChange }: { value?: QuoteDaysValue; onChange: (v: QuoteDaysValue | undefined) => void }) {
  const q: QuoteDaysValue = value ?? {};
  const today = new Date();
  const [view, setView] = useState({ y: today.getFullYear(), m: today.getMonth() });
  // Empty lists and an unset window are dropped, so a card with nothing in it saves as "not set".
  const update = (patch: Partial<QuoteDaysValue>) => {
    const next: QuoteDaysValue = { ...q, ...patch };
    if (!next.weekly?.length) delete next.weekly;
    if (!next.everyNthWeek?.length) delete next.everyNthWeek;
    if (!next.dates?.length) delete next.dates;
    if (!next.window) delete next.window;
    onChange(Object.keys(next).length ? next : undefined);
  };
  const weekly = q.weekly ?? [];
  const nth = q.everyNthWeek ?? [];
  const dates = q.dates ?? [];
  const setNth = (i: number, p: Partial<{ weeks: number; day: number; from: string }>) =>
    update({ everyNthWeek: nth.map((r, j) => (j === i ? { ...r, ...p } : r)) });

  const first = new Date(view.y, view.m, 1);
  const lead = (first.getDay() + 6) % 7; // Monday first
  const count = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  const step = (by: number) => setView((v) => { const d = new Date(v.y, v.m + by, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const toggleDate = (d: string) => update({ dates: dates.includes(d) ? dates.filter((x) => x !== d) : [...dates, d].sort() });

  return (
    <Card title="Quote days">
      <p className="muted">The days you do measure-ups and quote visits. WorkBot only offers quote visits on these days. Fitting jobs are not affected. Leave everything empty and quote visits can be on any working day.</p>
      <div className="days" role="group" aria-label="Quote days every week">
        {DAYS.map((d, i) => (
          <label key={d} className="check"><input type="checkbox" checked={weekly.includes(i + 1)}
            onChange={(e) => update({ weekly: e.target.checked ? [...weekly, i + 1].sort() : weekly.filter((x) => x !== i + 1) })} />Every {d}</label>
        ))}
      </div>

      {nth.map((r, i) => (
        <div key={i} className="grid three">
          <Field label="Every how many weeks"><input type="number" min={2} max={12} value={r.weeks} onChange={(e) => setNth(i, { weeks: Number(e.target.value) })} /></Field>
          <Field label="On"><select value={r.day} onChange={(e) => setNth(i, { day: Number(e.target.value) })}>{DAYS.map((d, k) => <option key={d} value={k + 1}>{d}</option>)}</select></Field>
          <Field label="Starting from"><input type="date" value={r.from} onChange={(e) => setNth(i, { from: e.target.value })} /></Field>
          <button type="button" onClick={() => update({ everyNthWeek: nth.filter((_, j) => j !== i) })}>Remove</button>
        </div>
      ))}
      {nth.length < 7 && <button type="button" onClick={() => update({ everyNthWeek: [...nth, { weeks: 2, day: 6, from: iso(today.getFullYear(), today.getMonth(), today.getDate()) }] })}>Add "every other week" (or every 3rd, 4th…)</button>}

      <div className="field">
        <span className="label">One-off days</span>
        <span className="hint">Tick the days you want to do quotes, for example the day after a job finishes.</span>
        <div className="row">
          <button type="button" onClick={() => step(-1)} aria-label="Previous month">‹</button>
          <strong>{MONTHS[view.m]} {view.y}</strong>
          <button type="button" onClick={() => step(1)} aria-label="Next month">›</button>
        </div>
        <div className="calendar" role="grid" aria-label="One-off quote days" style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, maxWidth: 360 }}>
          {DAYS.map((d) => <span key={d} className="muted" style={{ textAlign: "center" }}>{d}</span>)}
          {cells.map((d, i) => d === null ? <span key={i} /> : (
            <button type="button" key={i} aria-pressed={dates.includes(iso(view.y, view.m, d))} onClick={() => toggleDate(iso(view.y, view.m, d))}
              style={dates.includes(iso(view.y, view.m, d)) ? { background: "#1F7A5C", color: "#fff" } : undefined}>{d}</button>
          ))}
        </div>
        {dates.length > 0 && <span className="hint">{dates.length} one-off {dates.length === 1 ? "day" : "days"} ticked.</span>}
      </div>

      <div className="grid two">
        <Field label="Earliest quote visit" hint="Optional. Leave both empty to use your working hours.">
          <input type="time" value={q.window?.start ?? ""} onChange={(e) => update({ window: e.target.value ? { start: e.target.value, end: q.window?.end ?? "17:00" } : undefined })} />
        </Field>
        <Field label="Latest finish">
          <input type="time" value={q.window?.end ?? ""} disabled={!q.window} onChange={(e) => q.window && update({ window: { start: q.window.start, end: e.target.value || q.window.end } })} />
        </Field>
      </div>
    </Card>
  );
}
