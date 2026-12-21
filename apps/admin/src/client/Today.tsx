import { Working } from "./Working";
import { useState } from "react";
import { Link } from "react-router-dom";
import { get, post } from "../api";
import { useBiz } from "../ctx";
import { Icon } from "../icons";
import { ErrorNote, Loading, today, useAction, useLoad, when } from "../ui";
import { Offer } from "../pages/Queue";
import { BY, FROM, KIND, dayLabel, firstName, greeting, hhmm } from "./words";
import { FixLink, type SendProblem } from "./FailedSend";

// The client's home: what needs their OK, then what WorkBot did for them. Nothing else.
export function Today() {
  const { id, business, canManage } = useBiz();
  const summary = useLoad(() => get(`/businesses/${id}`), [id]);
  const queue = useLoad(() => get(`/businesses/${id}/waiting`), [id]);
  const feed = useLoad(() => get(`/businesses/${id}/feed?limit=40`), [id]);
  const [note, setNote] = useState<{ text: string; offer?: string } | null>(null);
  const after = (n: { text: string; offer?: string } | null) => { setNote(n); queue.reload(); summary.reload(); feed.reload(); };

  const n = summary.data?.numbers, a = summary.data?.attention;
  const waiting: any[] = queue.data?.waiting ?? [];
  const dayAgo = Date.now() - 36 * 3600e3;
  const done: any[] = (feed.data?.items ?? []).filter((e: any) => e.who === "assistant" && new Date(e.at).getTime() > dayAgo).slice(0, 8);
  // One banner per conversation, saying why, so two failures on the same job aren't two identical lines.
  const failedByJob = new Map<string, any[]>();
  for (const d of a?.failedSends ?? []) failedByJob.set(d.conversation_id, [...(failedByJob.get(d.conversation_id) ?? []), d]);
  const problems: { key: string; text: string; to: string; fix?: SendProblem["fix"]; conversationId?: string; runs?: boolean }[] = a ? [
    ...[...failedByJob.entries()].map(([convId, ds]) => {
      const p: SendProblem | undefined = ds[0].problem;
      return { key: convId, to: `/b/${id}/inbox/${convId}`, fix: p?.fix, conversationId: convId,
        text: `${p?.title ?? "A reply didn't send"}${ds.length > 1 ? `: ${ds.length} replies are waiting` : ": one reply is waiting"}. Open it to try again or send it yourself.` };
    }),
    ...a.brokenConnections.map((c: any) => ({ key: c.id, text: `${c.label ?? c.kind.replace("_", " ")} has stopped working: ${c.last_error ?? "it needs reconnecting"}.`, to: `/b/${id}/connections` })),
    ...(a.failedRuns.length ? [{ key: "failed-runs", runs: true, to: `/b/${id}/audit`,
      text: a.failedRuns.length === 1 ? "WorkBot couldn't read one message. Open Audit to see which." : `WorkBot couldn't read ${a.failedRuns.length} messages. Open Audit to see which.` }] : []),
  ] : [];
  const clearRuns = useAction();

  return (
    <section className="today">
      <header className="chead">
        <span className="mono">{today()}</span>
        <h1>{greeting()}</h1>
        {n && (
          <p className="csummary">
            <strong>Since yesterday:</strong> {n.messages_today} {n.messages_today === 1 ? "message" : "messages"} in, {n.replies_sent_today} {n.replies_sent_today === 1 ? "reply" : "replies"} sent
            {n.times_held ? `, ${n.times_held} ${n.times_held === 1 ? "time" : "times"} pencilled in` : ""}.{" "}
            {waiting.length ? <strong>{waiting.length} {waiting.length === 1 ? "needs" : "need"} you.</strong> : "Nothing needs you."}
          </p>
        )}
        {business.status === "paused" && <p className="note">Paused: messages are kept, but no replies are written. Resume it in <Link to={`/b/${id}/setup`}>Set-up</Link>.</p>}
        {business.status === "watching" && <p className="note">Watch only: WorkBot shows what it would have done with each new enquiry, below. Nothing is sent. Switch it on in <Link to={`/b/${id}/setup`}>Set-up</Link> when you're ready.</p>}
        {business.status === "onboarding" && <p className="note">Still being set up, so nothing is written yet. See what's left in <Link to={`/b/${id}/setup`}>Set-up</Link>.</p>}
      </header>

      {problems.length > 0 && (
        <div className="cgroup">
          <h2 className="clabel">Needs fixing</h2>
          {problems.map((p) => (
            <div key={p.key} className="ccard problem">
              <Icon name="alert" size={20} />
              <Link to={p.to} className="problem-text"><span>{p.text}</span></Link>
              {p.fix && <FixLink fix={p.fix} conversationId={p.conversationId} className="problem-fix" />}
              {p.runs && canManage && <button className="problem-fix" disabled={clearRuns.busy} onClick={() => clearRuns.run(async () => { await post(`/businesses/${id}/failed-runs/dismiss`); summary.reload(); })}>Clear</button>}
              <Link to={p.to} aria-label="Open"><Icon name="chevron" size={18} /></Link>
            </div>
          ))}
          <ErrorNote message={clearRuns.error} />
        </div>
      )}

      {business.status === "watching" && <Watched />}

      <div className="cgroup" data-tour="needs-ok">
        <h2 className="clabel">Needs your OK{waiting.length ? ` · ${waiting.length}` : ""}</h2>
        {note && <Offer note={note} canManage={canManage} setNote={setNote} />}
        <ErrorNote message={queue.error} />
        {!queue.data && !queue.error && <Loading />}
        {queue.data && !waiting.length && <div className="ccard calm"><Icon name="check" size={20} /><span>All caught up. Nothing is waiting for you.</span></div>}
        {waiting.map((d) => <NeedsOk key={d.id} d={d} onDone={after} />)}
      </div>

      <div className="cgroup" data-tour="done">
        <div className="clabel-row"><h2 className="clabel">Done for you</h2><Link to={`/b/${id}/audit`} className="small">See everything in Audit</Link></div>
        <ErrorNote message={feed.error} />
        {feed.data && !done.length && <p className="muted small">Nothing yet today. Each thing WorkBot does shows up here.</p>}
        {done.length > 0 && (
          <ul className="crows">
            {done.map((e) => {
              const inner = <><span className="ctime">{hhmm(e.at)}</span><span className="ctext">{e.text}{dayLabel(e.at) !== "Today" && <span className="muted small"> · {dayLabel(e.at)}</span>}</span>{e.conversationId && <Icon name="chevron" size={18} />}</>;
              return <li key={e.id}>{e.conversationId ? <Link to={`/b/${id}/inbox/${e.conversationId}`}>{inner}</Link> : <div>{inner}</div>}</li>;
            })}
          </ul>
        )}
        <Link to={`/b/${id}/inbox`} className="small">All conversations</Link>
      </div>
    </section>
  );
}

/** One reply waiting for the owner: what came in, what WorkBot wrote, and Send / Change / Don't send. */
export function NeedsOk({ d, onDone, onTrail }: { d: any; onDone: (n: { text: string; offer?: string } | null) => void; onTrail?: boolean }) {
  const { id } = useBiz();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(d.body);
  const a = useAction();
  const said = d.said ?? {};
  const closer = d.needs_attention || !d.review_pass;
  const act = (verb: string, body?: unknown) => a.run(async () => {
    const r = await post(`/businesses/${id}/drafts/${d.id}/${verb}`, body);
    onDone(r?.automation ?? null);
  });
  return (
    <article className={`ccard ok ${closer ? "closer" : ""}`} aria-label={`Reply to ${d.name ?? "a customer"}`}>
      <div className="ok-top">
        <span className={`tag ${closer ? "amber" : "green"}`}>{closer ? "Have a closer look" : KIND[d.category] ?? (d.kind === "chase" ? "Quote follow-up" : d.kind === "feedback" ? "Feedback" : d.kind === "rebook" ? "Rebooking reminder" : d.kind === "winback" ? "Check-in" : d.kind === "invoice" ? "Payment reminder" : "Reply")}</span>
        <span className="muted small">{FROM[said.channel] ?? ""}{said.at ? ` · ${hhmm(said.at)}` : ""}</span>
      </div>
      <h3 className="ok-title">{d.name ?? "Customer"}{said.subject ? ` — ${said.subject}` : ""}</h3>
      {said.body && <p className="ok-said">“{said.body.length > 220 ? said.body.slice(0, 220) + "…" : said.body}”</p>}
      {closer && d.attention_reason && <p className="note error">{d.attention_reason}</p>}
      <div className="ok-draft">
        <span className="eyebrow">WorkBot's reply · by {BY[d.reply_route] ?? d.reply_route}{d.held > 0 ? ` · ${d.held} ${d.held === 1 ? "time" : "times"} pencilled in` : ""}</span>
        {editing
          ? <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} aria-label={`Your version of the reply to ${firstName(d.name)}`} />
          : <p className="draft-body">{d.body}</p>}
      </div>
      <ErrorNote message={a.error} />
      <div className="ok-actions">
        {editing ? (<>
          <button className="primary" disabled={a.busy || !text.trim()} onClick={() => act("edit", { body: text })}>Send my version</button>
          <button disabled={a.busy} onClick={() => { setEditing(false); setText(d.body); }}>Cancel</button>
        </>) : (<>
          <button className="primary" disabled={a.busy} onClick={() => act("approve")}>{d.lead_pending ? "Interested" : "Send"}</button>
          <button disabled={a.busy} onClick={() => setEditing(true)}>Change</button>
          <button className="quiet" disabled={a.busy} onClick={() => act("reject")}>{d.lead_pending ? "Not for me" : "Don't send"}</button>
          {!onTrail && <Link to={`/b/${id}/inbox/${d.conversation_id}`} className="ok-trail">Trail</Link>}
        </>)}
      </div>
    </article>
  );
}


/** Watch mode: what WorkBot would have done with each real enquiry, with its working. */
function Watched() {
  const { id } = useBiz();
  const obs = useLoad(() => get(`/businesses/${id}/observations`), [id]);
  const list: any[] = obs.data?.observations ?? [];
  return (
    <div className="cgroup" data-tour="watching">
      <h2 className="clabel">What I'd have done</h2>
      {!obs.data ? <p className="muted">Loading…</p> : !list.length
        ? <p className="muted">Nothing yet. When the next enquiry arrives, you'll see here what I'd have done and why. Want to see now? Use <strong>Try it</strong> in Set-up → How WorkBot works.</p>
        : list.map((o) => (
          <article key={o.id} className="ccard watched">
            <header className="row-top">
              <strong>{o.from_name ?? "Someone"}</strong>
              <span className="muted small">{when(o.received_at)} · {o.channel}</span>
            </header>
            {(o.subject || o.body) && <blockquote className="small">{o.subject ? <strong>{o.subject}. </strong> : null}{o.body}</blockquote>}
            <Working steps={o.steps} />
            {o.reply && (<>
              <h3 className="small">The reply I'd have written</h3>
              <p className="draft-body">{o.reply}</p>
            </>)}
            <p className="muted small">Not sent. <Link to={`/b/${id}/inbox/${o.conversation_id}`}>Open the conversation</Link> to reply yourself.</p>
          </article>
        ))}
    </div>
  );
}
