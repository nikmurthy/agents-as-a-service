import { useState } from "react";
import { get, put } from "../api";
import { ErrorNote, Loading, Page, useAction, useLoad } from "../ui";

const MODES: [string, string][] = [["hidden", "Hidden"], ["chosen", "Chosen businesses"], ["everyone", "Everyone"]];

// Master admin: which integrations businesses can see and connect.
export function Integrations() {
  const list = useLoad(() => get("/platform/integrations"), []);
  const biz = useLoad(() => get("/businesses"), []);
  if (list.error) return <ErrorNote message={list.error} />;
  if (!list.data || !biz.data) return <Loading />;
  const groups = [...new Set<string>(list.data.integrations.map((i: any) => i.group))];
  return (
    <Page title="Integrations" eyebrow="Admin only">
      <p className="lead">Choose which platforms businesses can see in their Connections: nobody, chosen businesses (for a trial) or everyone. You can always see and connect a hidden one for a business yourself.</p>
      <p className="muted small">Hiding one doesn't stop businesses already connected to it, so no booking breaks halfway through. To stop one, disconnect it in that business's Connections.</p>
      {groups.map((g) => (
        <section key={g}>
          <h2 className="clabel">{g}</h2>
          <div className="list">
            {list.data.integrations.filter((i: any) => i.group === g).map((i: any) => (
              <IntegrationRow key={i.id} i={i} businesses={biz.data.businesses} ready={list.data.ready} onDone={list.reload} />
            ))}
          </div>
        </section>
      ))}
    </Page>
  );
}

function IntegrationRow({ i, businesses, ready, onDone }: { i: any; businesses: any[]; ready: Record<string, boolean>; onDone: () => void }) {
  const [mode, setMode] = useState<string>(i.mode);
  const [chosen, setChosen] = useState<string[]>(i.businesses);
  const { busy, error, run } = useAction();
  const changed = mode !== i.mode || (mode === "chosen" && [...chosen].sort().join() !== [...i.businesses].sort().join());
  const save = () => run(async () => { await put(`/platform/integrations/${i.id}`, { mode, businesses: mode === "chosen" ? chosen : [] }); onDone(); });
  const pill = i.mode === "everyone" ? ["Everyone", "good"] : i.mode === "chosen" ? [`${i.businesses.length} business${i.businesses.length === 1 ? "" : "es"}`, "warn"] : ["Hidden", "bad"];
  return (
    <div className="row stack">
      <div className="row-top">
        <div>
          <strong>{i.name}</strong> <span className={`pill ${pill[1]}`}>{pill[0]}</span>
          <div className="muted small">For {i.for}. {i.connected ? `${i.connected} connected` : "Nobody connected yet"}{i.problems ? `, ${i.problems} with a problem` : ""}.</div>
        </div>
        <div className="row-meta">
          <label className="sr-only" htmlFor={`mode-${i.id}`}>Who sees {i.name}</label>
          <select id={`mode-${i.id}`} value={mode} disabled={busy} onChange={(e) => setMode(e.target.value)}>
            {MODES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <button className="primary" disabled={busy || !changed} onClick={save}>Save</button>
        </div>
      </div>
      {ready[i.id] === false && <p className="note small">Also needs the platform's {i.id === "outlook" ? "Microsoft" : i.name} app keys (see Keys) before businesses can sign in.</p>}
      {mode === "chosen" && (
        <fieldset className="chosen" disabled={busy}>
          <legend className="muted small">Shown to:</legend>
          {!businesses.length && <p className="muted">No businesses yet.</p>}
          {businesses.map((b) => (
            <label key={b.id} className="check">
              <input type="checkbox" checked={chosen.includes(b.id)}
                onChange={(e) => setChosen(e.target.checked ? [...chosen, b.id] : chosen.filter((x) => x !== b.id))} />
              {b.name} <span className="muted small">{b.pack}</span>
            </label>
          ))}
        </fieldset>
      )}
      <ErrorNote message={error} />
    </div>
  );
}
