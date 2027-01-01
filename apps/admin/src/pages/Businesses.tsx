import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { get, post, put } from "../api";
import type { Me } from "../App";
import { panel } from "../panel";
import { slugify } from "../slug";
import { WelcomeEmailEditor, type WelcomeDraft } from "../WelcomeEmail";
import { Card, Empty, ErrorNote, Field, Loading, Page, Status, useAction, useLoad, when } from "../ui";

export function Businesses({ me }: { me: Me }) {
  const { data, error, loading, reload } = useLoad(() => get("/businesses"), []);
  const [adding, setAdding] = useState(false);
  return (
    <Page title={panel === "team" ? "Businesses" : "Your businesses"} actions={panel === "team" && me.isAdmin && <button className="primary" onClick={() => setAdding(!adding)}>{adding ? "Cancel" : "Add a business"}</button>}>
      {adding && <NewBusiness onDone={() => { setAdding(false); reload(); }} />}
      <ErrorNote message={error} />
      {loading && !data && <Loading />}
      {data && !data.businesses.length && <Empty>No businesses yet.</Empty>}
      <div className="list">
        {data?.businesses.map((b: any) => (
          <div key={b.id}>
            <Link to={`/b/${b.id}`} className="row">
              <div><strong>{b.name}</strong><div className="muted">{b.slug}</div></div>
              <div className="row-meta">
                {b.drafts_waiting > 0 && <span className="pill warn">{b.drafts_waiting} waiting</span>}
                {b.connection_problems > 0 && <span className="pill bad">connection problem</span>}
                {b.failed_runs > 0 && <span className="pill bad">{b.failed_runs} couldn't be read</span>}
                {b.is_test && <span className="pill">Test</span>}
                <Status value={b.status} />
                {b.last_message_at && <span className="muted">{when(b.last_message_at)}</span>}
              </div>
            </Link>
            {panel === "team" && me.isAdmin && <RenameBusiness id={b.id} name={b.name} onDone={reload} />}
            {(b.locations ?? []).length > 1 && (
              <ul className="branches" aria-label={`Locations of ${b.name}`} style={{ listStyle: "none", margin: "4px 0 8px", padding: "0 0 0 28px" }}>
                {b.locations.map((l: any) => (
                  <li key={l.id} className="muted">{l.name}{l.isDefault ? " (main)" : ""}{l.active ? "" : " · switched off"}</li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </Page>
  );
}

function RenameBusiness({ id, name, onDone }: { id: string; name: string; onDone: () => void }) {
  const { busy, error, run } = useAction();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  if (!editing) return <p style={{ margin: "0 0 8px 28px" }}><button type="button" className="link" onClick={() => { setValue(name); setEditing(true); }}>Rename</button></p>;
  return (
    <form style={{ margin: "0 0 8px 28px" }} onSubmit={(e) => { e.preventDefault(); run(async () => { await put(`/businesses/${id}/name`, { name: value }); setEditing(false); onDone(); }); }}>
      <input aria-label={`New name for ${name}`} required maxLength={120} value={value} onChange={(e) => setValue(e.target.value)} />{" "}
      <button className="primary" disabled={busy || !value.trim()}>Save name</button>{" "}
      <button type="button" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>
      <ErrorNote message={error} />
    </form>
  );
}

function NewBusiness({ onDone }: { onDone: () => void }) {
  const { busy, error, field, run } = useAction();
  const [f, setF] = useState({ slug: "", name: "", pack: "trades", ownerName: "", ownerEmail: "" });
  const [made, setMade] = useState<{ id: string; googleLink: string; welcome: WelcomeDraft }>();
  const [slugEdited, setSlugEdited] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  // The short name follows the business name until someone types their own.
  const setName = (e: { target: { value: string } }) => setF({ ...f, name: e.target.value, slug: slugEdited ? f.slug : slugify(e.target.value) });
  const setSlug = (e: { target: { value: string } }) => { setSlugEdited(true); setF({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-") }); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const r = await post("/businesses", { slug: f.slug, name: f.name, pack: f.pack, owner: { name: f.ownerName, email: f.ownerEmail } });
      setMade(r);
    });
  };
  if (made) {
    return (
      <Card title="Business created" teamOnly>
        <p>Here's the welcome email for the owner, ready to send. Read it, change anything you like, then press Send. Nothing goes out until you do.</p>
        <WelcomeEmailEditor businessId={made.id} draft={made.welcome} onDone={onDone} />
        <p className="muted small">The link in the email works for 7 days. You can make a new one from Connections.</p>
      </Card>
    );
  }
  return (
    <Card title="New business" teamOnly>
      <form onSubmit={submit} className="grid">
        <Field label="Business name"><input required value={f.name} onChange={setName} /></Field>
        <Field label="Short name (used inside HeyWorkBot)" hint="Not a website address, so no .com. Filled in from the business name; lowercase letters, numbers and hyphens, 3 to 40. Can't be changed later."><input required minLength={3} maxLength={40} value={f.slug} onChange={setSlug} /></Field>
        <Field label="Type of business">
          <select value={f.pack} onChange={set("pack")}>
            <option value="trades">Trades</option><option value="flooring">Flooring</option><option value="practitioner">Practitioner</option>
          </select>
        </Field>
        <Field label="Owner's name"><input required value={f.ownerName} onChange={set("ownerName")} /></Field>
        <Field label="Owner's email" hint="They sign in with this address and approve replies in the Inbox."><input required type="email" value={f.ownerEmail} onChange={set("ownerEmail")} /></Field>
        <ErrorNote message={error ? (field ? `${error} (${field})` : error) : undefined} />
        <button className="primary" disabled={busy}>Create business</button>
      </form>
    </Card>
  );
}
