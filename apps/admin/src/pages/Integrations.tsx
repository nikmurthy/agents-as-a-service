import { useState } from "react";
import { get, put } from "../api";
import { ErrorNote, Loading, Page, useAction, useLoad } from "../ui";

const MODES: [string, string, string][] = [
  ["hidden", "Hidden", "No business sees it."],
  ["chosen", "Chosen businesses", "Only the businesses ticked below, e.g. for a trial."],
  ["everyone", "Everyone", "Every business sees it in Connections."],
];

// Master admin: which integrations businesses can see and connect.
export function Integrations() {
  const list = useLoad(() => get("/platform/integrations"), []);
  const biz = useLoad(() => get("/businesses"), []);
  if (list.error) return <ErrorNote message={list.error} />;
  if (!list.data || !biz.data) return <Loading />;
  const groups = [...new Set<string>(list.data.integrations.map((i: any) => i.group))];
  return (
    <Page title="Integrations" eyebrow="Team">
      <p className="lead">Choose which of the other platforms businesses can see in their Connections. You can always see and connect a hidden one for a business yourself, to try it out.</p>
      <p className="muted small">Hiding one doesn't stop businesses already connected to it, so no booking breaks halfway through. To stop one, disconnect it in that business's Connections.</p>
      {groups.map((g) => (
        <section key={g}>
          <h2 className="clabel">{g}</h2>
          {list.data.integrations.filter((i: any) => i.group === g).map((i: any) => (
            <IntegrationCard key={i.id} i={i} businesses={biz.data.businesses} ready={list.data.ready} onDone={list.reload} />
          ))}
        </section>
      ))}
    </Page>
  );
}

function IntegrationCard({ i, businesses, ready, onDone }: { i: any; businesses: any[]; ready: Record<string, boolean>; onDone: () => void }) {
  const [mode, setMode] = useState<string>(i.mode);
  const [chosen, setChosen] = useState<string[]>(i.businesses);
  const { busy, error, run } = useAction();
  const changed = mode !== i.mode || (mode === "chosen" && [...chosen].sort().join() !== [...i.businesses].sort().join());
  const save = () => run(async () => { await put(`/platform/integrations/${i.id}`, { mode, businesses: mode === "chosen" ? chosen : [] }); onDone(); });
  const pill = i.mode === "everyone" ? ["Shown to everyone", "good"] : i.mode === "chosen" ? [`Shown to ${i.businesses.length}`, "warn"] : ["Hidden", "bad"];
  return (
    <div className="card">
      <div className="agent-head">
        <h2>{i.name}</h2>
        <span className={`pill ${pill[1]}`}>{pill[0]}</span>
      </div>
      <p className="muted">For {i.for.toLowerCase()}. {i.connected ? `${i.connected} business${i.connected === 1 ? "" : "es"} connected` : "Nobody connected yet"}{i.problems ? `, ${i.problems} with a problem` : ""}.</p>
      {ready[i.id] === false && <p className="note">This also needs the platform's {i.id === "outlook" ? "Microsoft" : i.name} app keys. See Keys.</p>}
      <fieldset disabled={busy}>
        <legend className="sr-only">Who sees {i.name}</legend>
        {MODES.map(([value, label, hint]) => (
          <label key={value} className="choice">
            <input type="radio" name={`mode-${i.id}`} checked={mode === value} onChange={() => setMode(value)} />
            <span><strong>{label}</strong><br /><span className="muted small">{hint}</span></span>
          </label>
        ))}
        {mode === "chosen" && (
          <div className="list">
            {!businesses.length && <p className="muted">No businesses yet.</p>}
            {businesses.map((b) => (
              <label key={b.id} className="choice">
                <input type="checkbox" checked={chosen.includes(b.id)}
                  onChange={(e) => setChosen(e.target.checked ? [...chosen, b.id] : chosen.filter((x) => x !== b.id))} />
                <span>{b.name} <span className="muted small">{b.pack}</span></span>
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <ErrorNote message={error} />
      <div className="buttons"><button className="primary" disabled={busy || !changed} onClick={save}>Save</button></div>
    </div>
  );
}
