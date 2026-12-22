import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { get, post, put } from "../api";
import { useBiz } from "../ctx";
import { FailedSend } from "../client/FailedSend";
import { Card, Empty, ErrorNote, Loading, Page, Status, today, useAction, useLoad, when } from "../ui";

const CHANNEL: Record<string, string> = { whatsapp: "WhatsApp", email: "email", checkatrade: "Checkatrade", checkatrade_message: "Checkatrade", web_form: "website form", sms: "text", phone: "phone", facebook: "Messenger", instagram: "Instagram", google_review: "Google (public reply)" };
const ROUTE: Record<string, string> = { whatsapp: "WhatsApp", email: "email", checkatrade_message: "Checkatrade (paste in)", sms: "text (send yourself)", phone: "phone call", facebook: "Messenger", instagram: "Instagram", google_review: "Google (public reply)" };

export function Inbox() {
  const { id } = useBiz();
  const [params, setParams] = useSearchParams();
  const waiting = params.get("waiting") === "1";
  const { data, error, loading } = useLoad(() => get(`/businesses/${id}/conversations${waiting ? "?waiting=1" : ""}`), [id, waiting]);
  const many = new Set((data?.conversations ?? []).map((c: any) => c.location_name)).size > 1;
  return (
    <Page title="Inbox" eyebrow={today()} actions={
      <label className="check"><input type="checkbox" checked={waiting} onChange={(e) => setParams(e.target.checked ? { waiting: "1" } : {})} /> Only replies waiting for you</label>}>
      {data && (data.needsYou > 0
        ? <p className="note warn" role="status"><strong>{data.needsYou} {data.needsYou === 1 ? "customer needs" : "customers need"} you</strong>: a reply is written and waiting for you to approve, change or replace.</p>
        : <p className="muted">Nothing needs you right now.</p>)}
      <ErrorNote message={error} />
      {loading && !data && <Loading />}
      {data && !data.conversations.length && <Empty>{waiting ? "No replies are waiting." : "No conversations yet."}</Empty>}
      <div className="list">
        {data?.conversations.map((c: any) => (
          <Link key={c.id} to={`/b/${id}/inbox/${c.id}`} className="row">
            <div><strong>{c.name ?? "Unknown"}</strong>{many && c.location_name && <span className="pill muted">{c.location_name}</span>}<div className="muted preview-clamp">{c.preview}{c.preview && c.preview.length >= 300 ? "…" : ""}</div></div>
            <div className="row-meta">
              {c.over_cap && <span className="pill warn">Over this location's monthly limit</span>}
              {c.needs_attention && <span className="pill bad">Have a closer look</span>}
              {c.drafts_waiting > 0 && <span className="pill warn">Reply waiting for you</span>}
              <span className="muted">{when(c.last_activity_at)}</span>
            </div>
          </Link>
        ))}
      </div>
    </Page>
  );
}

export function Conversation() {
  const { id } = useBiz();
  const { convId } = useParams();
  const { data, error, reload } = useLoad(() => get(`/businesses/${id}/conversations/${convId}`), [id, convId]);
  // Replies on their way show in the thread as "Sending…"; check back until they've gone (or failed).
  const sending: any[] = data?.drafts.filter((d: any) => d.status === "approved") ?? [];
  useEffect(() => {
    if (!sending.length) return;
    const t = setTimeout(reload, 2500);
    return () => clearTimeout(t);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <ErrorNote message={error} />;
  if (!data) return <Loading />;
  const failed: any[] = data.drafts.filter((d: any) => d.status === "failed");
  // Cards are for what needs you: replies to approve, and ones to send yourself. Sent ones are in the thread above.
  const cards = data.drafts.filter((d: any) => d.status === "pending_approval" || d.status === "manual");
  return (
    <Page title={data.conversation.name ?? "Conversation"} actions={<Link to={`/b/${id}/inbox`}>Back to inbox</Link>}>
      <div className="thread">
        {data.messages.map((m: any) => (
          <div key={m.id} className={`bubble ${m.direction}`}>
            <div className="muted small">{m.direction === "in" ? (m.from_name ?? "Customer") : m.from_name === "owner" ? "You, from the WhatsApp app" : m.auto_sent ? "✓ Sent automatically" : "✓ Sent"} · {CHANNEL[m.channel] ?? m.channel.replace("_", " ")} · {when(m.received_at)}</div>
            {m.subject && <strong>{m.subject}</strong>}
            <p>{m.body ?? <em className="muted">Removed</em>}</p>
          </div>
        ))}
        {sending.map((d: any) => (
          <div key={d.id} className="bubble out sending" role="status">
            <div className="muted small">Sending… · {ROUTE[d.reply_route] ?? d.reply_route}</div>
            <p>{d.body}</p>
          </div>
        ))}
        {failed.map((d: any) => <FailedSend key={d.id} d={{ ...d, conversation_id: data.conversation.id }} onChange={reload} />)}
      </div>
      {data.lead && <CheckatradeLead lead={data.lead} contact={data.contact} convId={data.conversation.id} bizId={id} onChange={reload} replyWaiting={data.drafts.some((d: any) => d.status === "pending_approval")} />}
      <Quote conv={data.conversation} bizId={id} onChange={reload} />
      <JobDone conv={data.conversation} bizId={id} onChange={reload} />
      <Personal conv={data.conversation} bizId={id} onChange={reload} />
      {cards.map((d: any) => <Draft key={d.id} draft={d} bizId={id} onChange={reload} contact={data.contact} customer={data.conversation.name} leadPending={data.lead?.decision === "pending" && d.kind === "reply"} isLead={!!data.lead} />)}
      {!data.conversation.ignored_at && <WriteReply convId={data.conversation.id} bizId={id} onChange={reload} />}
    </Page>
  );
}

/**
 * Write your own reply. "Check before sending" shows exactly what goes, to whom and how; only then can it be sent.
 * A reply still waiting for approval is replaced, so the customer never gets two.
 */
export function WriteReply({ convId, bizId, onChange }: { convId: string; bizId: string; onChange: () => void }) {
  const [text, setText] = useState("");
  const [plan, setPlan] = useState<any>();
  const [sent, setSent] = useState<string>();
  const { busy, error, run } = useAction();
  const check = () => run(async () => { setSent(undefined); setPlan(await get(`/businesses/${bizId}/conversations/${convId}/reply`)); });
  const send = () => run(async () => {
    await post(`/businesses/${bizId}/conversations/${convId}/reply`, { body: text });
    setSent(`Sending to ${plan.customer} by ${ROUTE[plan.route] ?? plan.route}.`); setText(""); setPlan(undefined); onChange();
  });
  return (
    <Card title="Write your own reply">
      {!plan ? (
        <>
          <label className="sr-only" htmlFor="own-reply">Your reply</label>
          <textarea id="own-reply" rows={4} value={text} onChange={(e) => { setText(e.target.value); setSent(undefined); }} placeholder="Type what you'd like to say" />
          <ErrorNote message={error} />
          {sent && <p className="note good" role="status">{sent}</p>}
          <div className="buttons"><button className="primary" disabled={busy || !text.trim()} onClick={check}>Check before sending</button></div>
        </>
      ) : (
        <>
          <p><strong>{plan.canSend ? `This goes to ${plan.customer} by ${ROUTE[plan.route] ?? plan.route}` : "This can't be sent from here"}</strong>{plan.canSend && plan.to ? <span className="muted"> ({plan.to})</span> : null}</p>
          <div className="bubble out preview"><p>{text}</p></div>
          {plan.canSend && plan.replaces > 0 && <p className="note">The reply waiting for you will be dropped, so {plan.customer} only gets this one.</p>}
          {!plan.canSend && <p className="note bad" role="alert">{plan.reason}</p>}
          <ErrorNote message={error} />
          <div className="buttons">
            {plan.canSend && <button className="primary" disabled={busy} onClick={send}>Send</button>}
            <button disabled={busy} onClick={() => setPlan(undefined)}>Change it</button>
          </div>
        </>
      )}
    </Card>
  );
}

/** Checkatrade doesn't allow automated access, so the owner makes this one decision there by hand. */
export function CheckatradeLead({ lead, contact, convId, bizId, onChange, replyWaiting }: { lead: any; contact: any; convId: string; bizId: string; onChange: () => void; replyWaiting: boolean }) {
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const { busy, error, run } = useAction();
  const save = () => run(async () => { await post(`/businesses/${bizId}/conversations/${convId}/contact-details`, { email, phone }); setEmail(""); setPhone(""); onChange(); });
  const open = lead.job_url ? <a href={lead.job_url} target="_blank" rel="noreferrer">Open the job in Checkatrade</a> : <>Open the job in the Checkatrade app (Jobs)</>;
  const known = contact?.email || contact?.phone;
  return (
    <Card title="Checkatrade lead">
      {lead.decision === "pending" && (<>
        <p>{lead.suggestion === "interested" ? <>Suggested: <strong>I'm interested</strong>.</> : <>Suggested: <strong>Not for me</strong> ({lead.suggestion_reason ?? "doesn't look like a fit"}).</>}</p>
        {replyWaiting
          ? <p className="muted">Decide with the reply below: <em>Interested</em> approves it for you to paste into Checkatrade; <em>Not for me</em> sends nothing.</p>
          : <ol><li>{open}</li><li>Tap <strong>Not for me</strong></li><li>Choose: {lead.suggestion_reason ?? "the reason that fits"}</li></ol>}
      </>)}
      {lead.decision === "not_for_me" && (
        <ol><li>{open}</li><li>Tap <strong>Not for me</strong></li><li>Choose: {lead.suggestion_reason ?? "the reason that fits"}</li></ol>
      )}
      {lead.decision === "interested" && (<>
        <ol><li>{open}</li><li>Tap <strong>I'm interested</strong></li><li>Paste the approved reply into the chat</li>
          <li>Add the customer's phone or email below, so the next replies can go to them directly</li></ol>
        {known && <p className="muted">On file: {[contact.phone, contact.email].filter(Boolean).join(" · ")}</p>}
        <div className="form-row">
          <label>Phone<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="07…" /></label>
          <label>Email<input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="name@example.com" /></label>
        </div>
        <ErrorNote message={error} />
        <div className="buttons"><button className="primary" disabled={busy || !(email.trim() || phone.trim())} onClick={save}>Save details</button></div>
        {lead.details_added_at && <p className="note good">Details added {when(lead.details_added_at)}. Replies can now go to them directly.</p>}
      </>)}
    </Card>
  );
}

export function Quote({ conv, bizId, onChange }: { conv: any; bizId: string; onChange: () => void }) {
  const { busy, error, run } = useAction();
  const set = (sent: boolean) => run(async () => { await post(`/businesses/${bizId}/conversations/${conv.id}/quote`, { sent }); onChange(); });
  return (
    <Card title="Quote">
      {conv.quoted_at
        ? <p className="muted">Marked as sent {when(conv.quoted_at)}.{conv.chased_at ? " A follow-up has been drafted." : " If they go quiet, a follow-up will be drafted for you to approve (when \"Chase quotes\" is on)."}</p>
        : <p className="muted">Sent this customer a quote? Mark it and the assistant can nudge them if they go quiet.</p>}
      <ErrorNote message={error} />
      <div className="buttons">
        {conv.quoted_at
          ? <button disabled={busy} onClick={() => set(false)}>Not sent after all</button>
          : <button disabled={busy} onClick={() => set(true)}>Mark quote as sent</button>}
      </div>
    </Card>
  );
}

/** For work not booked through the calendar: marking it done lets the assistant ask for feedback (when that's on in Flows). */
export function JobDone({ conv, bizId, onChange }: { conv: any; bizId: string; onChange: () => void }) {
  const { busy, error, run } = useAction();
  const { canManage } = useBiz();
  const [offerQuoteDay, setOfferQuoteDay] = useState(false);
  const [quoteDayNote, setQuoteDayNote] = useState<string>();
  const set = (done: boolean) => run(async () => { await post(`/businesses/${bizId}/conversations/${conv.id}/done`, { done }); setOfferQuoteDay(done && canManage); setQuoteDayNote(undefined); onChange(); });
  const makeQuoteDay = () => run(async () => {
    const r: any = await post(`/businesses/${bizId}/quote-days/add-date`, {});
    setOfferQuoteDay(false);
    setQuoteDayNote(r.added ? "Done. Tomorrow is now a quote day. You can change quote days in Settings." : "Tomorrow was already a quote day.");
  });
  const booked = conv.booked_until && !conv.completed_at;
  return (
    <Card title="Job">
      {conv.feedback_asked_at ? <p className="muted">Feedback was asked for {when(conv.feedback_asked_at)}.</p>
        : conv.completed_at ? <p className="muted">Marked as done {when(conv.completed_at)}. If "Feedback" is on in <Link to={`/b/${bizId}/flows?step=feedback`}>Flows</Link>, the customer will be asked how it went.</p>
        : booked ? <p className="muted">Booked until {when(conv.booked_until)}. Once it's over, the customer can be asked how it went (Flows → Feedback).</p>
        : <p className="muted">Finished the work? Mark it done and the assistant can ask the customer how it went.</p>}
      <ErrorNote message={error} />
      {quoteDayNote && <p className="muted">{quoteDayNote}</p>}
      {offerQuoteDay && (
        <div className="buttons">
          <span>Make tomorrow a quote day?</span>
          <button disabled={busy} onClick={makeQuoteDay}>Yes, make tomorrow a quote day</button>
          <button disabled={busy} onClick={() => setOfferQuoteDay(false)}>No thanks</button>
        </div>
      )}
      {!conv.feedback_asked_at && (
        <div className="buttons">
          {conv.completed_at
            ? <button disabled={busy} onClick={() => set(false)}>Not done after all</button>
            : <button disabled={busy} onClick={() => set(true)}>Job done</button>}
        </div>
      )}
    </Card>
  );
}

/** A personal chat on the owner's one WhatsApp number (a friend, family): ignore the person, and forget what they said. */
/** Buttons for a message WorkBot set aside as spam or a personal chat: remove it for good, or say it is a customer after all. */
export function SetAsideActions({ conv, bizId, onChange, canManage, onRemoved }: { conv: any; bizId: string; onChange: () => void; canManage: boolean; onRemoved?: () => void }) {
  const { busy, error, run } = useAction();
  if (!conv.set_aside || !canManage) return null;
  return (
    <div className="set-aside-actions">
      <ErrorNote message={error} />
      <div className="buttons">
        <button disabled={busy} onClick={() => run(async () => { await post(`/businesses/${bizId}/conversations/${conv.id}/set-aside-is-customer`); onChange(); })}>It's a customer</button>
        <button className="danger" disabled={busy} onClick={() => confirm("Remove this message? It can't be undone.") && run(async () => { await post(`/businesses/${bizId}/conversations/${conv.id}/remove-set-aside`); (onRemoved ?? onChange)(); })}>Remove</button>
      </div>
    </div>
  );
}

export function Personal({ conv, bizId, onChange }: { conv: any; bizId: string; onChange: () => void }) {
  const { busy, error, run } = useAction();
  if (conv.ignored_at) return (
    <Card title="Ignored">
      <p className="muted">You chose to ignore this person {when(conv.ignored_at)}. Their messages aren't kept or answered.</p>
      <ErrorNote message={error} />
      <div className="buttons"><button disabled={busy} onClick={() => run(async () => { await post(`/businesses/${bizId}/conversations/${conv.id}/unignore`); onChange(); })}>Stop ignoring</button></div>
    </Card>
  );
  return (
    <details className="card quiet">
      <summary>Not a customer?</summary>
      <p className="muted">If this is a friend or family member, ignore them. Anything waiting is dropped, what they said is deleted here, and new messages from them won't be kept or answered. Your chat in WhatsApp isn't touched.</p>
      <ErrorNote message={error} />
      <div className="buttons"><button className="danger" disabled={busy} onClick={() => confirm("Ignore this person? What they said will be deleted here.") && run(async () => { await post(`/businesses/${bizId}/conversations/${conv.id}/ignore`); onChange(); })}>Ignore this person</button></div>
    </details>
  );
}

/** For replies we can't send ourselves: what the owner does with the wording above. */
function yourself(route: string, customer?: string, phone?: string) {
  const first = (customer ?? "").trim().split(/\s+/)[0] || "the customer";
  if (route === "checkatrade_message") return "Copy this and paste it into the job's chat in Checkatrade.";
  if (route === "sms") return `Text this to ${first}${phone ? ` on ${phone}` : ""}.`;
  if (route === "phone") return `Call ${first}${phone ? ` on ${phone}` : ""}. Use the wording above as a guide.`;
  return "Send this yourself.";
}

/** Why a reply was rejected: one tap, a fixed list (so no customer details), used to test new WorkBot versions. */
const REJECT_REASONS: [string, string][] = [
  ["wrong_facts", "Wrong details"], ["wrong_tone", "Doesn't sound like me"], ["too_long", "Too long"],
  ["should_not_reply", "Shouldn't reply"], ["other", "Something else"],
];

export function Draft({ draft, bizId, onChange, leadPending, isLead, contact, customer }: { draft: any; bizId: string; onChange: () => void; leadPending?: boolean; isLead?: boolean; contact?: any; customer?: string }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(draft.body);
  const { busy, error, run } = useAction();
  const pending = draft.status === "pending_approval";
  const { canManage } = useBiz();
  const [automation, setAutomation] = useState<{ text: string; offer?: string } | null>(null);
  const act = (verb: string, body?: unknown) => run(async () => {
    const r = await post(`/businesses/${bizId}/drafts/${draft.id}/${verb}`, body);
    setAutomation(r?.automation ?? null); setEditing(false); onChange();
  });
  const answer = (on: boolean) => run(async () => {
    const r = await put(`/businesses/${bizId}/automations/${automation!.offer}`, { on });
    setAutomation({ text: r.message }); onChange();
  });
  return (
    <Card title={`${({ chase: "Quote follow-up", feedback: "Feedback request", rebook: "Rebooking reminder", winback: "Check-in", invoice: "Payment reminder" } as Record<string, string>)[draft.kind] ?? "Reply"} by ${ROUTE[draft.reply_route] ?? draft.reply_route}`}>
      <div className="row-meta"><Status value={draft.status} />
        {pending && (draft.needs_attention || draft.review?.pass === false ? <span className="pill bad">Have a closer look</span> : <span className="pill good">Looks good</span>)}
        {draft.edited && <span className="pill muted">you changed it</span>}{draft.auto_sent && <span className="pill good">sent automatically</span>}<span className="muted">{when(draft.created_at)}</span></div>
      {draft.needs_attention ? <p className="note error">{draft.attention_reason}</p> : draft.attention_reason && pending && <p className="note">🔎 {draft.attention_reason}</p>}
      {editing ? <textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} aria-label="Reply wording" /> : <p className="draft-body">{draft.body}</p>}
      <ErrorNote message={error} />
      {pending && (
        <div className="buttons dock">
          {editing ? (<>
            <button className="primary" disabled={busy || !text.trim()} onClick={() => act("edit", { body: text })}>Send my version</button>
            <button disabled={busy} onClick={() => { setEditing(false); setText(draft.body); }}>Cancel</button>
          </>) : (<>
            <button className="primary" disabled={busy} onClick={() => act("approve")}>{leadPending ? "Interested" : "Approve and send"}</button>
            <button disabled={busy} onClick={() => setEditing(true)}>Edit</button>
            <button className="danger" disabled={busy} onClick={() => act("reject")}>{leadPending ? "Not for me" : "Reject"}</button>
          </>)}
        </div>
      )}
      {draft.status === "manual" && <p className="note">{yourself(draft.reply_route, customer, contact?.phone)}</p>}
      {draft.status === "rejected" && draft.kind === "reply" && !isLead && (draft.reject_reason ? (
        <p className="muted small">Not sent: {REJECT_REASONS.find(([k]) => k === draft.reject_reason)?.[1] ?? "something else"}.</p>
      ) : (<>
        <p className="muted small">What was wrong with it? One tap helps WorkBot get better (optional).</p>
        <div className="buttons">
          {REJECT_REASONS.map(([k, label]) => <button key={k} disabled={busy} onClick={() => act("reject-reason", { reason: k })}>{label}</button>)}
        </div>
      </>))}
      {automation && (<>
        <p className={`note ${automation.offer ? "" : "good"}`}>{automation.text}</p>
        {automation.offer && (canManage ? (
          <div className="buttons">
            <button className="primary" disabled={busy} onClick={() => answer(true)}>Yes, automate</button>
            <button disabled={busy} onClick={() => answer(false)}>Keep asking me</button>
          </div>
        ) : <p className="muted small">The business owner can switch this on in Flows.</p>)}
      </>)}
    </Card>
  );
}
