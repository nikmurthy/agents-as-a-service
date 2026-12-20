import { useState } from "react";
import { get, post } from "./api";
import { Card, ErrorNote, Field, useAction } from "./ui";

export interface WelcomeDraft { from: string; to: string; subject: string; text: string }

/** The welcome email for a business owner: read it, change it, press Send. Nothing goes out until Send. */
export function WelcomeEmailEditor({ businessId, draft, onDone }: { businessId: string; draft: WelcomeDraft; onDone?: () => void }) {
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.text);
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);
  const mail = useAction();
  const todo = /\[time \d\]/.test(body);
  const send = () => mail.run(async () => { await post(`/businesses/${businessId}/welcome-email`, { subject, text: body }); setSent(true); });
  const copy = async () => { try { await navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`); setCopied(true); } catch { /* the text is selectable too */ } };
  return (
    <div className="grid">
      <Field label="From"><input value={draft.from} readOnly /></Field>
      <Field label="To"><input value={draft.to} readOnly /></Field>
      <Field label="Subject"><input value={subject} onChange={(e) => { setSubject(e.target.value); setSent(false); }} /></Field>
      <Field label="Message"><textarea rows={20} value={body} onChange={(e) => { setBody(e.target.value); setSent(false); }} /></Field>
      <ErrorNote message={mail.error} />
      <p className="muted small">In the email, the link in [square brackets] shows as a button. Replace [time 1], [time 2] and [time 3] with real times to offer for a call, or delete those lines.</p>
      {todo && <p className="note">Fill in the call times before sending.</p>}
      {sent && <p className="muted">Sent to {draft.to}.</p>}
      <div className="row-meta">
        <button className="primary" disabled={mail.busy || sent || todo || !subject.trim() || !body.trim()} onClick={send}>{mail.busy ? "Sending…" : sent ? "Sent" : "Send from hello@heyworkbot.com"}</button>
        <button onClick={copy}>{copied ? "Copied" : "Copy email"}</button>
        {onDone && <button onClick={onDone}>Done</button>}
      </div>
    </div>
  );
}

/** On a business's Overview, for the team: prepare the welcome email again (with a fresh link) and send it. */
export function WelcomeEmailCard({ businessId }: { businessId: string }) {
  const [draft, setDraft] = useState<WelcomeDraft>();
  const load = useAction();
  return (
    <Card title="Welcome email" teamOnly>
      {!draft ? (
        <>
          <p className="muted">Prepare the email that welcomes the owner and gives them the link to connect Gmail and Google Calendar. You read it first; nothing is sent until you press Send.</p>
          <ErrorNote message={load.error} />
          <button disabled={load.busy} onClick={() => load.run(async () => setDraft((await get(`/businesses/${businessId}/welcome-email`)).welcome))}>{load.busy ? "Preparing…" : "Prepare welcome email"}</button>
        </>
      ) : <WelcomeEmailEditor businessId={businessId} draft={draft} onDone={() => setDraft(undefined)} />}
    </Card>
  );
}
