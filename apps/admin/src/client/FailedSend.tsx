import { Link } from "react-router-dom";
import { post } from "../api";
import { useBiz } from "../ctx";
import { ErrorNote, useAction } from "../ui";

/** What the server says about a failed send (src/send-errors.ts). */
export type SendProblem = {
  kind: string;
  title: string;
  fix?: { label: string; to: "connections" | "write" | "link"; href?: string };
  retryable: boolean;
};

/** Where a fix button goes. "write" stays on the conversation, where "Write your own reply" is. */
export function FixLink({ fix, conversationId, className }: { fix: NonNullable<SendProblem["fix"]>; conversationId?: string; className?: string }) {
  const { id } = useBiz();
  if (fix.to === "link" && fix.href) return <a className={className} href={fix.href} target="_blank" rel="noreferrer">{fix.label}</a>;
  const to = fix.to === "connections" ? `/b/${id}/connections` : `/b/${id}/inbox/${conversationId ?? ""}`;
  return <Link className={className} to={to}>{fix.label}</Link>;
}

/** A reply that didn't send, on the job's page: why, what to press, and Try again once the connection works. */
export function FailedSend({ d, onChange }: { d: any; onChange: () => void }) {
  const { id } = useBiz();
  const a = useAction();
  const p: SendProblem | undefined = d.problem;
  const retry = () => a.run(async () => { await post(`/businesses/${id}/drafts/${d.id}/retry`); onChange(); });
  const dismiss = () => a.run(async () => { await post(`/businesses/${id}/drafts/${d.id}/dismiss`); onChange(); });
  return (
    <div className="bubble out failed" role="alert">
      <div className="small"><strong>Couldn't send</strong>{p ? `: ${p.title}` : d.send_error ? `: ${d.send_error}` : ""}</div>
      {d.send_error && p && p.kind !== "other" && <div className="muted small">The service said: {d.send_error}</div>}
      <p>{d.body}</p>
      <ErrorNote message={a.error} />
      <div className="ok-actions">
        {p?.retryable && <button className="primary" disabled={a.busy} onClick={retry}>Try again</button>}
        {p?.fix && <FixLink fix={p.fix} conversationId={d.conversation_id} className="small" />}
        <button className="link" disabled={a.busy} onClick={dismiss}>I've dealt with it</button>
      </div>
    </div>
  );
}
