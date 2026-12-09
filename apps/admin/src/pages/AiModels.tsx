import { useState } from "react";
import { get, put } from "../api";
import { Card, ErrorNote, Loading, useAction, useLoad } from "../ui";

const AGENT: Record<string, string> = { triage: "Read and sort (triage)", booking: "Booking", drafting: "Writing replies (drafting)", reviewer: "Checking replies (reviewer)" };
const ORDER = ["triage", "booking", "drafting", "reviewer"];
const agentName = (id: string) => AGENT[id] ?? id;

// Which AI provider and model runs each agent, for every business or one. Shown on the Agents page;
// provider keys (and testing them) are on the Keys page.
export function ModelChoices() {
  const d = useLoad(() => get("/platform/agent-models"), []);
  const [biz, setBiz] = useState("");
  if (d.error) return <ErrorNote message={d.error} />;
  if (!d.data) return <Loading />;
  const { providers, defaults, overrides, businesses } = d.data;
  const agents = [...d.data.agents].sort((a: any, b: any) => (ORDER.indexOf(a.id) + 99) % 99 - (ORDER.indexOf(b.id) + 99) % 99);
  const override = overrides.find((o: any) => o.id === biz)?.agents ?? {};
  return (
    <>
      <Card title="Which AI runs each agent">
        <p className="muted small">Anything not set uses Claude. Before switching real businesses away from Claude, add the provider to the privacy notice. If a provider fails, that run falls back to Claude. Keys for other providers are on the <a href="#/platform">Keys</a> page.</p>
        <div className="list">
          {agents.map((a: any) => <ModelRow key={a.id} agent={a} current={defaults[a.id]} providers={providers} onDone={d.reload} />)}
        </div>
      </Card>
      <Card title="Try a different AI for one business">
        <label className="field"><span>Business</span>
          <select value={biz} onChange={(e) => setBiz(e.target.value)}>
            <option value="">Choose a business…</option>
            {businesses.map((b: any) => <option key={b.id} value={b.id}>{b.name}{overrides.some((o: any) => o.id === b.id) ? " (has its own models)" : ""}</option>)}
          </select>
        </label>
        {biz && <div className="list">
          {agents.map((a: any) => <ModelRow key={`${biz}-${a.id}`} agent={a} current={override[a.id]} inherited={defaults[a.id]} providers={providers} businessId={biz} onDone={d.reload} />)}
        </div>}
        {!!overrides.length && <p className="muted small">Businesses with their own models: {overrides.map((o: any) => o.name).join(", ")}.</p>}
      </Card>
    </>
  );
}

function ModelRow({ agent, current, inherited, providers, businessId, onDone }: {
  agent: any; current?: { provider: string; model: string }; inherited?: { provider: string; model: string };
  providers: any[]; businessId?: string; onDone: () => void;
}) {
  const [provider, setProvider] = useState(current?.provider ?? "");
  const [model, setModel] = useState(current?.model ?? "");
  const { busy, error, run } = useAction();
  const p = providers.find((x) => x.id === provider);
  const changed = provider !== (current?.provider ?? "") || (provider && model !== (current?.model ?? ""));
  const fallsBack = inherited ? `${providers.find((x) => x.id === inherited.provider)?.name ?? inherited.provider}: ${inherited.model}` : `Claude: ${agent.builtIn}`;
  const save = () => run(async () => {
    await put(`/platform/agent-models/${agent.id}`, { choice: provider ? { provider, model } : null, ...(businessId ? { businessId } : {}) });
    onDone();
  });
  return (
    <div className="row stack">
      <div>
        <strong>{agentName(agent.id)}</strong>
        <div className="muted small">{current ? "Set here" : businessId ? `Same as every business (${fallsBack})` : `Built in (${fallsBack})`}</div>
      </div>
      <div className="model-controls">
          <label className="sr-only" htmlFor={`p-${businessId ?? "all"}-${agent.id}`}>Provider for {agentName(agent.id)}</label>
          <select id={`p-${businessId ?? "all"}-${agent.id}`} value={provider} disabled={busy} onChange={(e) => { setProvider(e.target.value); setModel(""); }}>
            <option value="">{businessId ? "Same as every business" : "Built in (Claude)"}</option>
            {providers.map((x: any) => <option key={x.id} value={x.id} disabled={!x.configured && x.id !== current?.provider}>{x.name}{x.configured ? "" : " (no key yet)"}</option>)}
          </select>
          {provider && <input aria-label={`Model for ${agentName(agent.id)}`} placeholder={p?.modelHint} value={model} disabled={busy} onChange={(e) => setModel(e.target.value)} />}
          <button className="primary" disabled={busy || !changed || (!!provider && !model.trim())} onClick={save}>Save</button>
      </div>
      {p && !p.configured && <p className="note small">{p.name} has no key set, so this agent is using Claude until it has one.</p>}
      <ErrorNote message={error} />
    </div>
  );
}
