import { useState } from "react";
import { Link } from "react-router-dom";
import { get, put } from "../api";
import { useBiz } from "../ctx";
import { Icon } from "../icons";
import { ErrorNote, Loading, useAction, useLoad } from "../ui";
import { WHO, WROTE, WROTE_SHORT, dayLabel, download, hhmm } from "./words";

// Everything that happened, in plain words, newest first: who did it (you, WorkBot, a customer) and why.
// Search and filter it, open any job's trail, or export it.

const FILTERS: [string, string][] = [["", "All"], ["assistant", "WorkBot"], ["you", "You"], ["customer", "Customers"]];
const CAT: Record<string, string> = { answer_question: "answering questions", offer_times: "offering times", confirm_booking: "confirming bookings", quote_followup: "quote follow-ups", feedback_request: "feedback requests" };
const PAGE = 100;

export function Audit() {
  const { id, canManage, isAdmin } = useBiz();
  const [who, setWho] = useState("");
  const [q, setQ] = useState("");
  const [before, setBefore] = useState<number>();
  const [older, setOlder] = useState<any[]>([]);
  const [switched, setSwitched] = useState<Record<string, string>>({});
  const feed = useLoad(() => get(`/businesses/${id}/feed?limit=${PAGE}${before ? `&before=${before}` : ""}`), [id, before]);
  const summary = useLoad(() => get(`/businesses/${id}`), [id]);
  const wrote = useLoad(() => get(`/businesses/${id}/authorship?days=30`), [id]);
  const a = useAction();
  const all: any[] = [...older, ...(feed.data?.items ?? [])];
  const words = q.trim().toLowerCase();
  const items = all.filter((e) => (!who || e.who === who) && (!words || `${e.text} ${e.why ?? ""}`.toLowerCase().includes(words)));
  const week = summary.data?.week;
  const back = (cat: string) => a.run(async () => {
    const r = await put(`/businesses/${id}/automations/${cat}`, { on: false });
    setSwitched({ ...switched, [cat]: r.message }); feed.reload();
  });
  const exportCsv = () => download(`heyworkbot-audit-${new Date().toISOString().slice(0, 10)}.csv`, [
    "when,who,what,written by,why",
    ...items.map((e) => [new Date(e.at).toISOString(), WHO[e.who] ?? e.who, e.text, e.authorship ? WROTE[e.authorship] : "", e.why ?? ""].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")),
  ].join("\n"), "text/csv");

  return (
    <section className="audit">
      <header className="chead row-head">
        <div><span className="mono">Everything, on the record</span><h1>Audit</h1></div>
        <button disabled={!items.length} onClick={exportCsv}><Icon name="download" size={18} />Export</button>
      </header>

      {week && (
        <div className="cstrip" aria-label="The last 7 days">
          <div><strong>{week.messagesIn}</strong><span>Messages in</span></div>
          <div><strong>{week.repliesSent}</strong><span>Replies sent</span></div>
          <div><strong>{week.booked}</strong><span>Booked</span></div>
          <div><strong>{week.sentAutomatically ?? 0}</strong><span>Sent automatically</span></div>
        </div>
      )}
      {week && <p className="muted small cstrip-note">The last 7 days.</p>}

      {wrote.data && (wrote.data.agent + wrote.data.agentEdited + wrote.data.human + wrote.data.auto > 0) && (<>
        <h2 className="clabel">Who wrote what was sent</h2>
        <div className="cstrip" aria-label="Who wrote what was sent, the last 30 days">
          <div><strong>{wrote.data.agent}</strong><span>WorkBot, approved as written</span></div>
          <div><strong>{wrote.data.agentEdited}</strong><span>WorkBot's draft, edited{wrote.data.typicalEditPct != null ? ` (about ${wrote.data.typicalEditPct}% changed)` : ""}</span></div>
          <div><strong>{wrote.data.human}</strong><span>Written by a person</span></div>
          <div><strong>{wrote.data.auto}</strong><span>Sent automatically</span></div>
        </div>
        <p className="muted small cstrip-note">The last 30 days. Every message sent records who wrote it and who approved it, and that record stays when the wording is deleted under your data settings.</p>
      </>)}

      <div className="cfilters">
        <label className="csearch"><Icon name="search" size={18} /><span className="sr-only">Search</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name or a word" /></label>
        <div className="chips" role="group" aria-label="Who did it">
          {FILTERS.map(([v, l]) => <button key={v} className={`chip ${who === v ? "on" : ""}`} aria-pressed={who === v} onClick={() => setWho(v)}>{l}</button>)}
        </div>
      </div>

      <ErrorNote message={feed.error ?? a.error} />
      {!feed.data && !feed.error && <Loading />}
      {feed.data && !items.length && <p className="muted">{all.length ? "Nothing matches." : "Nothing has happened yet. Each step shows up here in plain words."}</p>}

      {items.length > 0 && (
        <div className="ccard flush">
          <ul className="crows log">
            {items.map((e, i) => {
              const head = i === 0 || dayLabel(items[i - 1].at) !== dayLabel(e.at);
              const body = (
                <>
                  <span className="ctime">{hhmm(e.at)}</span>
                  <span className="ctext">{e.text}{e.why && <span className="muted small cwhy">Why: {e.why}</span>}</span>
                  <span className={`tag ${e.who}`}>{WHO[e.who] ?? e.who}</span>
                  {e.authorship && <span className={`tag wrote ${e.authorship}`} title={WROTE[e.authorship]}>{WROTE_SHORT[e.authorship]}</span>}
                </>
              );
              return (
                <li key={e.id}>
                  {head && <h3 className="cday">{dayLabel(e.at)}</h3>}
                  {e.conversationId ? <Link to={`/b/${id}/inbox/${e.conversationId}`} aria-label={`${e.text} Open this job's trail`}>{body}</Link> : <div>{body}</div>}
                  {e.automatic && canManage && !switched[e.automatic] && (
                    <button className="link cswitch" disabled={a.busy} onClick={() => back(e.automatic)}>Switch {CAT[e.automatic] ?? "these"} back to asking me</button>)}
                  {e.automatic && switched[e.automatic] && <p className="muted small cswitch">{switched[e.automatic]}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {feed.data && feed.data.items.length >= PAGE && (
        <button onClick={() => { setOlder(all); setBefore(all[all.length - 1].id); }}>Show older</button>
      )}
      {isAdmin && <p className="small"><Link to={`/b/${id}/activity`}>Technical log (agent runs and raw audit entries)</Link></p>}
    </section>
  );
}
