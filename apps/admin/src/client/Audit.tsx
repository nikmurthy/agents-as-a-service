import { useState } from "react";
import { Link } from "react-router-dom";
import { get, put } from "../api";
import { useBiz } from "../ctx";
import { Icon } from "../icons";
import { ErrorNote, Loading, TeamTag, useAction, useLoad } from "../ui";
import { WHO, WROTE, WROTE_SHORT, dayLabel, download, hhmm } from "./words";

// Everything that happened, grouped by customer: one card per customer per day says what happened last,
// and opens to show each step in order and why. Search, filter, open the conversation, or export it.

const FILTERS: [string, string][] = [["", "Everything"], ["assistant", "What WorkBot did"], ["you", "What you did"], ["customer", "Customers"]];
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

  const groups = groupByJob(items);
  return (
    <section className="audit">
      <header className="chead row-head">
        <div><span className="mono">Everything, on the record</span><h1>Audit</h1></div>
        <button disabled={!items.length} onClick={exportCsv}><Icon name="download" size={18} />Export</button>
      </header>

      <p className="audit-intro">
        A record of everything WorkBot and your team did, grouped by customer. Open a customer to see each step and why it happened.
        {week && <> In the last 7 days: <strong>{week.messagesIn}</strong> {week.messagesIn === 1 ? "message" : "messages"} in, <strong>{week.repliesSent}</strong> {week.repliesSent === 1 ? "reply" : "replies"} sent, <strong>{week.booked}</strong> booked{week.sentAutomatically ? <>, <strong>{week.sentAutomatically}</strong> sent automatically</> : null}.</>}
        {" "}<Link to={`/b/${id}/reports`}>More in Reports</Link>
      </p>

      <div className="cfilters">
        <label className="csearch"><Icon name="search" size={18} /><span className="sr-only">Search</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a customer's name or a word" /></label>
        <div className="chips" role="group" aria-label="Who did it">
          {FILTERS.map(([v, l]) => <button key={v} className={`chip ${who === v ? "on" : ""}`} aria-pressed={who === v} onClick={() => setWho(v)}>{l}</button>)}
        </div>
      </div>

      <ErrorNote message={feed.error ?? a.error} />
      {!feed.data && !feed.error && <Loading />}
      {feed.data && !items.length && <p className="muted">{all.length ? "Nothing matches." : "Nothing has happened yet. Each step shows up here in plain words."}</p>}

      {groups.map((g, gi) => (
        <div key={g.key}>
          {(gi === 0 || groups[gi - 1].day !== g.day) && <h3 className="cday">{g.day}</h3>}
          <Job g={g} id={id} canManage={canManage} switched={switched} busy={a.busy} onBack={back} />
        </div>
      ))}
      {feed.data && feed.data.items.length >= PAGE && (
        <button onClick={() => { setOlder(all); setBefore(all[all.length - 1].id); }}>Show older</button>
      )}
      {isAdmin && <p className="small"><Link to={`/b/${id}/activity`}>Technical log (agent runs and raw audit entries)</Link> <TeamTag /></p>}
    </section>
  );
}

type Group = { key: string; day: string; customer?: string; conversationId?: string; items: any[] };

/** Newest first: one group per customer per day; anything not about a customer goes under "Your account". */
function groupByJob(items: any[]): Group[] {
  const out: Group[] = [], index = new Map<string, Group>();
  for (const e of items) {
    const day = dayLabel(e.at), key = `${day}|${e.conversationId ?? "account"}`;
    let g = index.get(key);
    if (!g) { g = { key, day, customer: e.customer, conversationId: e.conversationId, items: [] }; index.set(key, g); out.push(g); }
    g.items.push(e);
  }
  return out;
}

/** Oldest first, with several pencilled-in times shown as one line. */
function steps(items: any[]) {
  const out: any[] = [];
  for (const e of [...items].reverse()) {
    const prev = out[out.length - 1];
    if (e.held && prev?.held && prev.why === e.why) { prev.times.push(e.held); continue; }
    out.push(e.held ? { ...e, times: [e.held] } : e);
  }
  return out.map((e) => e.times?.length > 1
    ? { ...e, text: `Pencilled in ${e.times.length} times in your calendar for ${e.customer ?? "them"}: ${e.times.join("; ")}.` } : e);
}

function Job({ g, id, canManage, switched, busy, onBack }: { g: Group; id: string; canManage: boolean; switched: Record<string, string>; busy: boolean; onBack: (c: string) => void }) {
  const [open, setOpen] = useState(false);
  const latest = g.items[0];
  const list = steps(g.items);
  return (
    <article className="ccard job">
      <header className="job-head">
        <div>
          <strong>{g.conversationId ? (g.customer ? `Enquiry from ${g.customer}` : "Enquiry") : "Your account"}</strong>
          <span className="muted small"> · {hhmm(latest.at)}</span>
          <p className="job-latest">{latest.text}</p>
          {!open && latest.why && <p className="muted small job-why">{latest.why}</p>}
        </div>
        <span className={`tag ${latest.who}`}>{WHO[latest.who] ?? latest.who}</span>
      </header>
      {latest.automatic && canManage && !switched[latest.automatic] && (
        <button className="link cswitch" disabled={busy} onClick={() => onBack(latest.automatic)}>Switch {CAT[latest.automatic] ?? "these"} back to asking me</button>)}
      {latest.automatic && switched[latest.automatic] && <p className="muted small cswitch">{switched[latest.automatic]}</p>}
      <div className="job-actions">
        {list.length > 1 && <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide the steps" : `Show the ${list.length} steps`}</button>}
        {g.conversationId && <Link to={`/b/${id}/inbox/${g.conversationId}`}>Open the conversation</Link>}
      </div>
      {open && (
        <ol className="job-steps">
          {list.map((e: any) => (
            <li key={e.id}>
              <span className="ctime">{hhmm(e.at)}</span>
              <span className="ctext">{e.text}{e.why && <span className="muted small cwhy">{e.why}</span>}</span>
              <span className={`tag ${e.who}`}>{WHO[e.who] ?? e.who}{e.authorship && e.authorship !== "human" ? ` · ${WROTE_SHORT[e.authorship]}` : ""}</span>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}
