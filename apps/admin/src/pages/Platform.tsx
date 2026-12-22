import { useState } from "react";
import { get, post } from "../api";
import { ErrorNote, Loading, Page, useAction, useLoad } from "../ui";

// Every key the platform uses, in one place: services and AI providers. Values never reach the browser,
// only whether each is set and whether it works. Which AI runs which agent is chosen on the Agents page.
const NEEDED = ["claude", "google", "whatsapp"];

export function Platform() {
  const status = useLoad(() => get("/platform/status"), []);
  const models = useLoad(() => get("/platform/agent-models"), []);
  const worker = useLoad(() => get("/platform/worker"), []);
  if (status.error || models.error) return <ErrorNote message={status.error ?? models.error} />;
  if (!status.data || !models.data) return <Loading />;
  const services: any[] = status.data.services;
  const others: any[] = models.data.providers.filter((p: any) => p.id !== "anthropic"); // Claude is the first service
  const needed = services.filter((s) => NEEDED.includes(s.id)), optional = services.filter((s) => !NEEDED.includes(s.id));
  const missingNeeded = needed.filter((s) => !s.ready).length;
  const setCount = services.filter((s) => s.ready).length + others.filter((p) => p.configured).length;
  return (
    <Page title="Keys" eyebrow="Admin only">
      <p className="lead">Every key the platform uses, in one list: {setCount} of {services.length + others.length} set. Businesses never need these; they connect their own accounts by signing in.</p>
      {missingNeeded > 0
        ? <p className="note error">{missingNeeded === 1 ? "One key the platform needs is" : `${missingNeeded} keys the platform needs are`} missing. Businesses can't be answered until {missingNeeded === 1 ? "it's" : "they're"} set.</p>
        : <p className="note good">Everything the platform needs is set.</p>}
      {worker.data && <p className={`note ${worker.data.state === "stalled" ? "error" : ""}`}>{worker.data.lastRunAt ? `The worker last ran at ${new Date(worker.data.lastRunAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.` : "The worker has not reported yet."}{worker.data.state === "stalled" ? ` It has stopped: ${worker.data.overdueJobs} waiting.` : ""}</p>}
      {status.data.agentMode === "mock" && <p className="note">Agents are in practice mode: they don't call any AI.</p>}

      <h2 className="section-label">Needed</h2>
      <div className="list">{needed.map((s) => <ServiceRow key={s.id} s={s} />)}</div>

      <h2 className="section-label">Optional: only for the integrations you switch on</h2>
      <div className="list">{optional.map((s) => <ServiceRow key={s.id} s={s} />)}</div>

      <h2 className="section-label">Other AI providers</h2>
      <p className="muted small">Only needed if you run an agent on something other than Claude (choose that on the <a href="#/agents">Agents</a> page).</p>
      <div className="list">{others.map((p) => <ProviderRow key={p.id} p={p} />)}</div>

      <details className="card">
        <summary><strong>How to add or change a key</strong></summary>
        <ol className="steps">
          <li>Open Bitwarden → Secrets Manager → project <strong>Agents-as-a-Service</strong>.</li>
          <li>Add or edit the secret, with the name exactly as shown here, for example <code>ANTHROPIC_API_KEY</code>.</li>
          <li>In GitHub, run the <strong>Deploy production</strong> workflow. It copies the keys to the app.</li>
          <li>Come back here and press <strong>Test</strong>.</li>
        </ol>
        <p className="muted small">Keys can't be typed into this app on purpose: if someone got into the admin app, they still couldn't read or change them.</p>
      </details>
    </Page>
  );
}

function Keys({ keys }: { keys: { name: string; set: boolean }[] }) {
  return (
    <ul className="keys inline">
      {keys.map((k) => <li key={k.name}><span className={k.set ? "tick" : "cross"} aria-hidden>{k.set ? "✓" : "✗"}</span><code>{k.name}</code><span className="sr-only">{k.set ? " set" : " not set"}</span></li>)}
    </ul>
  );
}

function ServiceRow({ s }: { s: any }) {
  const { busy, error, run } = useAction();
  const [result, setResult] = useState<{ ok: boolean; detail: string }>();
  return (
    <div className="row stack">
      <div className="row-top">
        <div><strong>{s.name}</strong> <span className={`pill ${s.ready ? "good" : NEEDED.includes(s.id) ? "bad" : "warn"}`}>{s.ready ? "Set" : "Not set"}</span></div>
        <button disabled={busy || !s.ready} onClick={() => run(async () => setResult(await post(`/platform/test/${s.id}`)))}>{busy ? "Testing…" : "Test"}</button>
      </div>
      <p className="muted small">{s.purpose}</p>
      <Keys keys={s.keys} />
      {!s.ready && <p className="muted small">Where to find it: {s.where}</p>}
      {result && <p className={`note small ${result.ok ? "good" : "error"}`} role="status">{result.detail}</p>}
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
      <div className="row-top">
        <div><strong>{p.name}</strong> <span className={`pill ${p.configured ? "good" : ""}`}>{p.configured ? "Set" : "Not set"}</span></div>
        {p.configured && (
          <div className="model-controls">
            <input aria-label={`Model to test on ${p.name}`} placeholder={p.modelHint} value={model} onChange={(e) => setModel(e.target.value)} />
            <button disabled={busy || !model.trim()} onClick={() => run(async () => setResult(await post(`/platform/agent-models/test`, { provider: p.id, model })))}>{busy ? "Testing…" : "Test"}</button>
          </div>
        )}
      </div>
      <p className="muted small">{p.where}</p>
      <Keys keys={p.keys.map((name: string) => ({ name, set: p.configured }))} />
      {!p.configured && <p className="muted small">{p.setup}</p>}
      {result && <p className={`note small ${result.ok ? "good" : "error"}`} role="status">{result.detail}</p>}
      <ErrorNote message={error} />
    </div>
  );
}
