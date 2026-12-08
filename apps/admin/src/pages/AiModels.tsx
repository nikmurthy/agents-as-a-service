import { useState } from "react";
import { get, post, put } from "../api";
import { Card, ErrorNote, Loading, Page, useAction, useLoad } from "../ui";

const AGENT: Record<string, string> = { triage: "Read and sort (triage)", booking: "Booking", drafting: "Writing replies (drafting)", reviewer: "Checking replies (reviewer)" };
const ORDER = ["triage", "booking", "drafting", "reviewer"];
const agentName = (id: string) => AGENT[id] ?? id;

// Master admin: which AI provider and model runs each agent, platform-wide or for one business.
export function AiModels() {
  const d = useLoad(() => get("/platform/agent-models"), []);
  const [biz, setBiz] = useState("");
  if (d.error) return <ErrorNote message={d.error} />;
  if (!d.data) return <Loading />;
  const { providers, defaults, overrides, businesses } = d.data;
  const agents = [...d.data.agents].sort((a: any, b: any) => (ORDER.indexOf(a.id) + 99) % 99 - (ORDER.indexOf(b.id) + 99) % 99);
  const override = overrides.find((o: any) => o.id === biz)?.agents ?? {};
  return (
    <Page title="AI models" eyebrow="Team">
      <p className="lead">Choose which AI runs each agent. Set a default for every business, then change it for one business if you want to try something. Anything not set uses Claude.</p>
      <p className="note">Customers' messages go to whichever provider runs an agent. Before switching real businesses away from Claude, add the provider to the privacy notice and its supplier list, and check where it processes data (shown below). If a provider fails, that run falls back to Claude automatically.</p>

      <Card title="For every business">
        <div className="list">
          {agents.map((a: any) => <ModelRow key={a.id} agent={a} current={defaults[a.id]} providers={providers} onDone={d.reload} />)}
        </div>
      </Card>

      <Card title="For one business">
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

      <Card title="Providers">
        <div className="list">{providers.map((p: any) => <ProviderRow key={p.id} p={p} />)}</div>
        <p className="muted small">Keys go in Bitwarden under the names shown, then run the Deploy production workflow.</p>
      </Card>
    </Page>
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

function ProviderRow({ p }: { p: any }) {
  const [model, setModel] = useState("");
  const [result, setResult] = useState<{ ok: boolean; detail: string }>();
  const { busy, error, run } = useAction();
  return (
    <div className="row stack">
      <div>
          <strong>{p.name}</strong> <span className={`pill ${p.configured ? "good" : "bad"}`}>{p.configured ? "Key set" : "No key"}</span>
          <div className="muted small">{p.where}</div>
          <div className="muted small">Keys: <code>{p.keys.join(", ")}</code>. {p.setup}</div>
      </div>
      <div className="model-controls">
          <input aria-label={`Model to test on ${p.name}`} placeholder={p.modelHint} value={model} onChange={(e) => setModel(e.target.value)} />
          <button disabled={busy || !model.trim()} onClick={() => run(async () => setResult(await post(`/platform/agent-models/test`, { provider: p.id, model })))}>Test</button>
      </div>
      {result && <p className={`note small ${result.ok ? "good" : "error"}`} role="status">{result.detail}</p>}
      <ErrorNote message={error} />
    </div>
  );
}
