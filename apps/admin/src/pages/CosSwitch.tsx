import { useState } from "react";
import { Link } from "react-router-dom";
import { get, put } from "../api";
import { useBiz } from "../ctx";
import { Card, ErrorNote, useAction, useLoad } from "../ui";

// Admin only: switch the chief of staff on for a business, and cap its web searches each month ($10 per 1,000).
export function CosSwitch() {
  const { id } = useBiz();
  const d = useLoad(() => get(`/businesses/${id}/cos`), [id]);
  const [cap, setCap] = useState<number | "">("");
  const a = useAction();
  if (!d.data) return null;
  const { enabled, budget } = d.data;
  const value = cap === "" ? budget.cap : cap;
  const save = (on: boolean) => a.run(async () => { await put(`/businesses/${id}/cos/settings`, { enabled: on, monthlySearches: Number(value) }); d.reload(); });
  return (
    <Card title="Chief of staff: switch on for this business" teamOnly>
      <p className="muted small">WorkBot writes reports for the owner: a morning update, competitor and review checks, and answers to questions from the marketing assistant and the salesperson. It can look things up online. It never contacts customers.</p>
      <p className="muted small">Web searches cost about $10 per 1,000. Used this month: {budget.used} of {budget.cap}.</p>
      <label className="field"><span>Web searches a month</span>
        <input type="number" min={0} max={5000} value={value} onChange={(e) => setCap(e.target.value === "" ? "" : Number(e.target.value))} /></label>
      <div className="row-top">
        <button className={enabled ? "" : "primary"} disabled={a.busy} onClick={() => save(!enabled)}>{enabled ? "Switch off" : "Switch on"}</button>
        {enabled && <button disabled={a.busy} onClick={() => save(true)}>Save the limit</button>}
        {enabled && <Link to={`/b/${id}/staff`}>Open it</Link>}
      </div>
      <ErrorNote message={a.error} />
    </Card>
  );
}
