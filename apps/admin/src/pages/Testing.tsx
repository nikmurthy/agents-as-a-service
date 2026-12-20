import { useState } from "react";
import { get, post, put } from "../api";
import { panelUrl } from "../panel";
import { Empty, ErrorNote, Loading, Page, Status, useAction, useLoad, when } from "../ui";

// How the team tries new things before businesses get them: a pretend business in the live app (nothing it
// drafts is ever sent), where every new feature and hidden integration is switched on. When something works
// there, switch it on for everyone here.
export function Testing() {
  const d = useLoad(() => get("/platform/features"), []);
  const a = useAction();
  if (d.error) return <ErrorNote message={d.error} />;
  if (!d.data) return <Loading />;
  const { features, testBusinesses } = d.data;
  return (
    <Page title="Try new things" eyebrow="Admin only">
      <p className="lead">New screens and features show in a test business first. Try them there, then switch them on for everyone.</p>

      <h2 className="section-label">Test businesses</h2>
      <p className="muted small">A pretend business in the live app, with made-up customers. It starts in watch mode, and nothing it drafts is ever sent to anyone, even if you switch it on. Every new feature and every hidden integration is on for it. It's left out of Reports.</p>
      {!testBusinesses.length ? <Empty>No test business yet.</Empty> : (
        <div className="list">
          {testBusinesses.map((b: any) => (
            <div key={b.id} className="row">
              <div><strong>{b.name}</strong><div className="muted small">{b.slug}</div></div>
              <Status value={b.status} />
              <a className="button" href={`${panelUrl("client")}#/b/${b.id}`}>Open as the owner sees it</a>
            </div>
          ))}
        </div>
      )}
      <button className="primary" disabled={a.busy} onClick={() => a.run(async () => { await post("/platform/test-business", {}); d.reload(); })}>
        {a.busy ? "Setting it up…" : testBusinesses.length ? "Add another test business" : "Create a test business"}</button>

      <h2 className="section-label">New features</h2>
      <div className="list">
        {features.map((f: any) => (
          <div key={f.id} className="row">
            <div><strong>{f.name}</strong><div className="muted small">{f.what}</div></div>
            <span className={`pill ${f.mode === "everyone" ? "good" : "warn"}`}>{f.mode === "everyone" ? "On for everyone" : "Test businesses only"}</span>
            <button disabled={a.busy} onClick={() => a.run(async () => { await put(`/platform/features/${f.id}`, { mode: f.mode === "everyone" ? "testing" : "everyone" }); d.reload(); })}>
              {f.mode === "everyone" ? "Back to testing" : "Switch on for everyone"}</button>
          </div>
        ))}
      </div>
      <details className="card">
        <summary><strong>How a change gets here</strong></summary>
        <ol className="steps">
          <li>Every change runs the automated tests before it goes live.</li>
          <li>New screens and features go live switched on only for test businesses.</li>
          <li>Open the test business, try it as an owner would, and say if anything's wrong.</li>
          <li>When you're happy, press <strong>Switch on for everyone</strong>.</li>
        </ol>
        <p className="muted small">New integrations work the same way: test businesses always see them; choose who else does on the Integrations page.</p>
      </details>
      <ErrorNote message={a.error} />
    </Page>
  );
}

// Business refers business. The team sets how many extra free enquiries each side gets, and marks a business
// as paying (there's no billing in the platform yet), which gives the reward.
export function Referrals() {
  const d = useLoad(() => get("/platform/referrals"), []);
  const biz = useLoad(() => get("/businesses"), []);
  const [n, setN] = useState<number | "">("");
  const a = useAction();
  if (d.error || biz.error) return <ErrorNote message={d.error ?? biz.error} />;
  if (!d.data || !biz.data) return <Loading />;
  const STAGE: Record<string, string> = { signed_up: "Signed up", set_up: "Set up", paying: "Paying" };
  const unpaid = biz.data.businesses.filter((b: any) => !b.is_test && !b.paying_since && b.status !== "closed");
  return (
    <Page title="Referrals" eyebrow="Admin only">
      <p className="lead">Owners share their own link (Refer a business, in their panel). When a business they referred starts paying, both get extra free enquiries.</p>
      <div className="card">
        <p><strong>Extra free enquiries for each side:</strong> {d.data.enquiries ?? <em>not set yet</em>}</p>
        {!d.data.enquiries && <p className="muted small">Until you set it, referrals are recorded and the reward is given as soon as you do.</p>}
        <div className="cos-inline">
          <input type="number" min={1} max={500} value={n} placeholder={String(d.data.enquiries ?? "")} onChange={(e) => setN(e.target.value ? Number(e.target.value) : "")} aria-label="Extra free enquiries" />
          <button disabled={a.busy || !n} onClick={() => a.run(async () => { await put("/platform/referrals", { enquiries: n }); setN(""); d.reload(); })}>Save</button>
        </div>
      </div>

      <h2 className="section-label">Referrals</h2>
      {!d.data.referrals.length ? <Empty>No referrals yet.</Empty> : (
        <div className="list">
          {d.data.referrals.map((r: any) => (
            <div key={r.id} className="row">
              <div><strong>{r.referred ?? r.email ?? "Someone"}</strong><div className="muted small">Referred by {r.referrer} · {when(r.created_at)}</div></div>
              <span className={`pill ${r.status === "paying" ? "good" : "warn"}`}>{STAGE[r.status]}{r.rewarded_at ? ` · ${r.reward_enquiries} each given` : ""}</span>
            </div>
          ))}
        </div>
      )}

      <h2 className="section-label">Mark a business as paying</h2>
      <p className="muted small">Do this when they start paying. If someone referred them, both get their extra enquiries.</p>
      <div className="list">
        {unpaid.map((b: any) => (
          <div key={b.id} className="row">
            <div><strong>{b.name}</strong></div>
            <button disabled={a.busy} onClick={() => a.run(async () => { await post(`/businesses/${b.id}/paying`, {}); d.reload(); biz.reload(); })}>Mark as paying</button>
          </div>
        ))}
      </div>
      <ErrorNote message={a.error} />
    </Page>
  );
}
