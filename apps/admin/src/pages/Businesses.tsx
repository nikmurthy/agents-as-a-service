import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { get, post } from "../api";
import type { Me } from "../App";
import { panel } from "../panel";
import { slugify } from "../slug";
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
          <Link key={b.id} to={`/b/${b.id}`} className="row">
            <div><strong>{b.name}</strong><div className="muted">{b.slug}</div></div>
            <div className="row-meta">
              {b.drafts_waiting > 0 && <span className="pill warn">{b.drafts_waiting} waiting</span>}
              {b.connection_problems > 0 && <span className="pill bad">connection problem</span>}
              {b.is_test && <span className="pill">Test</span>}
              <Status value={b.status} />
              {b.last_message_at && <span className="muted">{when(b.last_message_at)}</span>}
            </div>
          </Link>
        ))}
      </div>
    </Page>
  );
}

function NewBusiness({ onDone }: { onDone: () => void }) {
  const { busy, error, field, run } = useAction();
  const [f, setF] = useState({ slug: "", name: "", pack: "trades", ownerName: "", ownerEmail: "" });
  const [made, setMade] = useState<{ id: string; googleLink: string; welcome: { from: string; to: string; subject: string; text: string } }>();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const mail = useAction();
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
      setSubject(r.welcome.subject);
      setBody(r.welcome.text);
    });
  };
  const send = () => mail.run(async () => { await post(`/businesses/${made!.id}/welcome-email`, { subject, text: body }); setSent(true); });
  const copy = async () => { try { await navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`); setCopied(true); } catch { /* the text is selectable too */ } };
  if (made) {
    return (
      <Card title="Business created">
        <p>Here's the welcome email for the owner, ready to send. Read it, change anything you like, then press Send. Nothing goes out until you do.</p>
        <div className="grid">
          <Field label="From"><input value={made.welcome.from} readOnly /></Field>
          <Field label="To"><input value={made.welcome.to} readOnly /></Field>
          <Field label="Subject"><input value={subject} onChange={(e) => { setSubject(e.target.value); setSent(false); }} /></Field>
          <Field label="Message"><textarea rows={14} value={body} onChange={(e) => { setBody(e.target.value); setSent(false); }} /></Field>
          <ErrorNote message={mail.error} />
          {sent && <p className="muted">Sent to {made.welcome.to}.</p>}
          <div className="row-meta">
            <button className="primary" disabled={mail.busy || sent || !subject.trim() || !body.trim()} onClick={send}>{mail.busy ? "Sending…" : sent ? "Sent" : "Send from hello@heyworkbot.com"}</button>
            <button onClick={copy}>{copied ? "Copied" : "Copy email"}</button>
            <button onClick={onDone}>Done</button>
          </div>
        </div>
        <p className="muted small">The link in the email works for 7 days. You can make a new one from Connections.</p>
      </Card>
    );
  }
  return (
    <Card title="New business">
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
