import { useState } from "react";

// Small, plain charts for Reports. One series each, in the brand green, so colour never carries identity;
// every chart has a hover tooltip and a table view. Numbers sit in text colours, not the series colour.

const GREEN = "#1F7A5C";

export function Stat({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      {note && <span className="stat-note">{note}</span>}
    </div>
  );
}

const shortWeek = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Vertical bars over weeks: one value per week. */
export function WeekBars({ title, data, unit }: { title: string; data: { week: string; value: number }[]; unit: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 200, pad = { l: 34, r: 8, t: 12, b: 26 };
  const max = Math.max(1, ...data.map((d) => d.value));
  const nice = max <= 5 ? 5 : Math.ceil(max / 5) * 5;
  const bw = (W - pad.l - pad.r) / Math.max(data.length, 1);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / nice);
  const every = Math.ceil(data.length / 6);
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${data.map((d) => `${shortWeek(d.week)} ${d.value}`).join(", ")}`} onMouseLeave={() => setHover(null)}>
          {[0, nice / 2, nice].map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#E1E6E2" strokeWidth={1} />
              <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className="axis">{t}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const x = pad.l + i * bw, h = H - pad.b - y(d.value), w = Math.max(2, Math.min(28, bw - 4));
            const cx = x + (bw - w) / 2;
            return (
              <g key={d.week} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${shortWeek(d.week)}: ${d.value} ${unit}`}>
                <rect x={x} y={pad.t} width={bw} height={H - pad.t - pad.b} fill="transparent" />
                {d.value > 0 && <path d={roundTop(cx, y(d.value), w, h)} fill={GREEN} opacity={hover == null || hover === i ? 1 : 0.45} />}
                {i % every === 0 && <text x={x + bw / 2} y={H - 8} textAnchor="middle" className="axis">{shortWeek(d.week)}</text>}
              </g>
            );
          })}
        </svg>
        {hover != null && data[hover] && (
          <div className="tip" style={{ left: `${((pad.l + (hover + 0.5) * bw) / W) * 100}%` }} role="status">
            <strong>{data[hover].value} {unit}</strong><span>week of {shortWeek(data[hover].week)}</span>
          </div>
        )}
      </div>
      <details className="table-view">
        <summary>Show as a table</summary>
        <table><thead><tr><th>Week of</th><th>{unit}</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.week}><td>{shortWeek(d.week)}</td><td>{d.value}</td></tr>)}</tbody></table>
      </details>
    </figure>
  );
}

/** A bar with a 4px rounded top, anchored to the baseline. */
function roundTop(x: number, top: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${top + h} Z`;
}

/** Horizontal bars: how many of each kind, labelled directly. */
export function Breakdown({ title, rows, unit }: { title: string; rows: { label: string; value: number }[]; unit: string }) {
  const total = rows.reduce((s, r) => s + r.value, 0);
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      {!total ? <p className="muted small">Nothing yet in this period.</p> : (
        <ul className="hbars">
          {rows.map((r) => (
            <li key={r.label} title={`${r.label}: ${r.value} ${unit} (${Math.round((r.value / total) * 100)}%)`}>
              <span className="hb-label">{r.label}</span>
              <span className="hb-track"><span className="hb-bar" style={{ width: `${(r.value / max) * 100}%` }} /></span>
              <span className="hb-value">{r.value} <span className="muted">· {Math.round((r.value / total) * 100)}%</span></span>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}
