import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { get, post } from "../api";
import { useBiz } from "../ctx";
import { Icon } from "../icons";
import { ErrorNote, Loading, useAction, useLoad, when } from "../ui";
import { CheckatradeLead, Draft, JobDone, Personal, Quote, WriteReply } from "../pages/Inbox";
import { Offer } from "../pages/Queue";
import { NeedsOk } from "./Today";
import { FROM, WHO, WROTE, dayLabel, download, hhmm, jobNo } from "./words";

// One job: what needs deciding, the conversation, and its audit trail — every step, who did it, and why.
export function Trail() {
  const { id, canManage, business } = useBiz();
  const { convId } = useParams();
  const [note, setNote] = useState<{ text: string; offer?: string } | null>(null);
  const conv = useLoad(() => get(`/businesses/${id}/conversations/${convId}`), [id, convId]);
  const trail = useLoad(() => get(`/businesses/${id}/conversations/${convId}/trail`), [id, convId]);
  const reload = () => { conv.reload(); trail.reload(); };
  const data = conv.data;
  const sending: any[] = data?.drafts.filter((d: any) => d.status === "approved") ?? [];
  useEffect(() => {
    if (!sending.length) return;
    const t = setTimeout(reload, 2500);
    return () => clearTimeout(t);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const cards: any[] = data?.drafts.filter((d: any) => d.status === "pending_approval" || d.status === "manual") ?? [];
  const [tab, setTab] = useState<"trail" | "messages">();
  if (conv.error) return <ErrorNote message={conv.error} />;
  if (!data) return <Loading />;
  const shown = tab ?? (cards.length ? "messages" : "trail");
  const c = data.conversation;
  const lastIn = [...data.messages].reverse().find((m: any) => m.direction === "in");
  const items: any[] = trail.data?.items ?? [];
  const channels = [...new Set<string>(data.messages.map((m: any) => FROM[m.channel] ?? m.channel))];
  const byYou = items.filter((e) => e.who === "you").length;
  const state = c.ignored_at ? ["Ignored", "grey"] : cards.some((d) => d.status === "pending_approval") ? ["Waiting for you", "amber"]
    : c.booked_until ? ["Booked", "green"] : c.completed_at ? ["Job done", "green"] : c.quoted_at ? ["Quote sent", "blue"] : ["Answered", "green"];

  const exportTrail = () => download(`heyworkbot-trail-${jobNo(c.id).slice(1)}.txt`, [
    `Audit trail for ${c.name ?? "a customer"} (job ${jobNo(c.id)})`, `Exported ${new Date().toLocaleString("en-GB")}`, "",
    ...items.map((e) => `${new Date(e.at).toLocaleString("en-GB")}  [${WHO[e.who] ?? e.who}]  ${e.text}${e.agent ? ` (${e.agent.id} v${e.agent.version})` : ""}${e.authorship ? `  Written: ${WROTE[e.authorship]}` : ""}${e.why ? `  Why: ${e.why}` : ""}`),
  ].join("\n"));

  return (
    <section className="trail">
      <Link to={`/b/${id}`} className="cback"><Icon name="back" size={18} />Inbox</Link>
      <header className="chead">
        <span className="mono">Job {jobNo(c.id)}</span>
        <h1>{c.name ?? "Customer"}</h1>
        <div className="chips">
          {channels.map((ch) => <span key={ch} className="chip">{ch}</span>)}
          {items.length > 0 && <span className="chip">{items.length} steps</span>}
          {byYou > 0 && <span className="chip">{byYou} by you</span>}
          <span className={`tag ${state[1]}`}>{state[0]}</span>
        </div>
      </header>

      {data.lead && <CheckatradeLead lead={data.lead} contact={data.contact} convId={c.id} bizId={id} onChange={reload} replyWaiting={cards.some((d) => d.status === "pending_approval")} />}
      {note && <Offer note={note} canManage={canManage} setNote={setNote} />}
      {cards.map((d) => d.status === "pending_approval"
        ? <NeedsOk key={d.id} onTrail onDone={(n) => { setNote(n); reload(); }} d={{ ...d, conversation_id: c.id, name: c.name, review_pass: d.review?.pass !== false,
            lead_pending: data.lead?.decision === "pending" && d.kind === "reply", said: lastIn && { channel: lastIn.channel, subject: lastIn.subject, body: lastIn.body, at: lastIn.received_at } }} />
        : <Draft key={d.id} draft={d} bizId={id} onChange={reload} contact={data.contact} customer={c.name} />)}

      <div className="ctabs" role="tablist" aria-label="Show">
        <button role="tab" aria-selected={shown === "trail"} className={shown === "trail" ? "on" : ""} onClick={() => setTab("trail")}>Audit trail</button>
        <button role="tab" aria-selected={shown === "messages"} className={shown === "messages" ? "on" : ""} onClick={() => setTab("messages")}>Messages</button>
      </div>

      {shown === "trail" ? (
        <div className="ccard">
          <ErrorNote message={trail.error} />
          {!trail.data && !trail.error && <Loading />}
          {trail.data && !items.length && <p className="muted">Nothing recorded for this job yet.</p>}
          <ol className="timeline">
            {items.map((e, i) => {
              const head = i === 0 || dayLabel(items[i - 1].at) !== dayLabel(e.at);
              return (
                <li key={`${e.id}-${i}`} className={e.who}>
                  {head && <span className="tl-day">{dayLabel(e.at)}</span>}
                  <div className="tl-row">
                    <span className="tl-dot" aria-hidden="true" />
                    <div className="tl-body">
                      <div className="tl-top"><strong>{e.text}</strong><span className="ctime">{hhmm(e.at)}</span></div>
                      <span className="muted small">{WHO[e.who] ?? e.who}{e.agent ? ` · ${e.agent.id} agent v${e.agent.version}` : ""}{e.why ? ` · ${e.why}` : ""}</span>
                      {e.authorship && <span className={`tag wrote ${e.authorship}`}>{WROTE[e.authorship]}</span>}
                      {e.authorship === "agent_edited" && e.draftId && <Changes bizId={id} draftId={e.draftId} />}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="buttons">
            <button disabled={!items.length} onClick={exportTrail}><Icon name="download" size={18} />Export trail</button>
          </div>
          <p className="muted small">The trail never holds what people wrote, only what happened. Message text is deleted after your data settings say.</p>
        </div>
      ) : (<>
        <div className="thread">
          {data.messages.map((m: any) => (
            <div key={m.id} className={`bubble ${m.direction}`}>
              <div className="muted small">{m.direction === "in" ? (m.from_name ?? "Customer") : m.from_name === "owner" ? "You, from the WhatsApp app" : m.auto_sent ? "Sent automatically" : "Sent"} · {FROM[m.channel] ?? m.channel} · {when(m.received_at)}</div>
              {m.direction === "out" && m.authorship && m.from_name !== "owner" && (
                <div className="small"><span className={`tag wrote ${m.authorship}`}>{WROTE[m.authorship]}{m.authorship === "agent_edited" && m.edit_ratio ? ` · about ${Math.round(m.edit_ratio * 100)}% changed` : ""}{m.approved_by_name && m.authorship !== "human" ? ` · approved by ${m.approved_by_name.split(" ")[0]}` : ""}</span></div>
              )}
              {m.subject && <strong>{m.subject}</strong>}
              <p>{m.body ?? <em className="muted">Removed under your data settings</em>}</p>
            </div>
          ))}
          {sending.map((d: any) => <div key={d.id} className="bubble out sending" role="status"><div className="muted small">Sending…</div><p>{d.body}</p></div>)}
          {data.drafts.filter((d: any) => d.status === "failed").map((d: any) => <Unsent key={d.id} draft={d} bizId={id} test={!!business.is_test} onChange={reload} />)}
        </div>
        {!c.ignored_at && <WriteReply convId={c.id} bizId={id} onChange={reload} />}
      </>)}

      <h2 className="clabel">This job</h2>
      <div className="cjob">
        <Quote conv={c} bizId={id} onChange={reload} />
        <JobDone conv={c} bizId={id} onChange={reload} />
      </div>
      <AddTo bizId={id} convId={c.id} onChange={reload} />
      <Personal conv={c} bizId={id} onChange={reload} />
    </section>
  );
}

/**
 * A reply that didn't go. In a test business that's by design, so it's a plain note. Otherwise the owner can
 * try again (once the cause is put right) or put it away if they've dealt with the customer another way;
 * either takes it off "Needs fixing" in the Inbox.
 */
function Unsent({ draft, bizId, test, onChange }: { draft: any; bizId: string; test: boolean; onChange: () => void }) {
  const { busy, error, run } = useAction();
  if (test) return <div className="bubble out sending" role="note"><div className="muted small">Not sent: this is a test business, so nothing goes to anyone</div><p>{draft.body}</p></div>;
  const act = (what: "retry" | "dismiss") => run(async () => { await post(`/businesses/${bizId}/drafts/${draft.id}/${what}`); onChange(); });
  return (
    <div className="bubble out failed" role="alert">
      <div className="small"><strong>Couldn't send</strong>{draft.send_error ? `: ${draft.send_error}` : ""}</div>
      <p>{draft.body}</p>
      <div className="buttons">
        <button disabled={busy} onClick={() => act("retry")}>Try again</button>
        <button disabled={busy} className="link" onClick={() => act("dismiss")}>I've dealt with it</button>
      </div>
      {error && <ErrorNote message={error} />}
    </div>
  );
}

/** Add this person to the business's Jobber or Workable, when connected. Once only. */
function AddTo({ bizId, convId, onChange }: { bizId: string; convId: string; onChange: () => void }) {
  const list = useLoad(() => get(`/businesses/${bizId}/conversations/${convId}/push`), [bizId, convId]);
  const { busy, error, run } = useAction();
  const systems: any[] = list.data?.systems ?? [];
  if (!systems.length) return null;
  const NAME: Record<string, string> = { jobber: "Jobber", workable: "Workable" };
  return (
    <div className="ccard">
      <ErrorNote message={error} />
      <div className="buttons">
        {systems.map((s) => s.added
          ? <span key={s.id} className="tag green">In {NAME[s.kind] ?? s.kind}</span>
          : <button key={s.id} disabled={busy} onClick={() => run(async () => { await post(`/businesses/${bizId}/conversations/${convId}/push/${s.id}`); list.reload(); onChange(); })}>Add to {NAME[s.kind] ?? s.kind}</button>)}
      </div>
    </div>
  );
}

/** WorkBot's draft beside what was sent, word by word: removed words struck through, added ones highlighted. */
function Changes({ bizId, draftId }: { bizId: string; draftId: string }) {
  const [open, setOpen] = useState(false);
  const d = useLoad(() => (open ? get(`/businesses/${bizId}/drafts/${draftId}/changes`) : Promise.resolve(undefined)), [open, bizId, draftId]);
  if (!open) return <button className="link small" onClick={() => setOpen(true)}>See what changed</button>;
  if (d.error) return <ErrorNote message={d.error} />;
  if (!d.data) return <Loading />;
  if (!d.data.changed) return <p className="muted small">The wording isn't kept any more (your data settings), but the record of the edit is.</p>;
  return (
    <div className="cdiff" aria-label="What changed">
      {wordDiff(d.data.original, d.data.sent).map(([op, w], i) => op === "=" ? <span key={i}>{w} </span>
        : op === "-" ? <del key={i}>{w}</del> : <ins key={i}>{w}</ins>)}
      <p className="muted small">Struck through: WorkBot's words you took out. Highlighted: words you added.</p>
    </div>
  );
}

function wordDiff(a: string, b: string): ["=" | "-" | "+", string][] {
  const x = a.split(/\s+/).filter(Boolean), y = b.split(/\s+/).filter(Boolean);
  const n = Math.min(x.length, 1500), m = Math.min(y.length, 1500);
  const t: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = x[i] === y[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out: ["=" | "-" | "+", string][] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) { out.push(["=", x[i]]); i++; j++; }
    else if (t[i + 1][j] >= t[i][j + 1]) out.push(["-", x[i++]]);
    else out.push(["+", y[j++]]);
  }
  while (i < n) out.push(["-", x[i++]]);
  while (j < m) out.push(["+", y[j++]]);
  return out;
}
