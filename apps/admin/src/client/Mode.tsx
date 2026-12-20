import { put } from "../api";
import { useBiz } from "../ctx";
import { ErrorNote, useAction } from "../ui";

// How WorkBot works for this business: watch only, on (you approve replies), or paused.
// Owners move between these once the team has set the business up.
const MODES = [
  { id: "watching", title: "Watch only", line: "WorkBot reads new enquiries and shows what it would have done, and why. Nothing is written for sending, held or sent." },
  { id: "active", title: "On", line: "WorkBot writes replies for you to approve, and only sends what you OK (or the kinds you've said can go automatically)." },
  { id: "paused", title: "Paused", line: "Messages are kept but nothing is written. For a holiday or a busy spell." },
] as const;

export function ModeCard({ className = "ccard" }: { className?: string }) {
  const { id, business, canManage, isAdmin } = useBiz();
  const act = useAction();
  const setUp = business.status === "onboarding";
  if (business.status === "closed" || (!canManage && !isAdmin)) return null;
  const set = (status: string) => act.run(async () => { await put(`/businesses/${id}/status`, { status }); location.reload(); });
  return (
    <div className={className}>
      <h2>How WorkBot works for you</h2>
      {business.status === "watching" && <p className="muted small">You start in Watch only, so there's nothing you need to set up here. When your set-up is done, switch to On.</p>}
      {setUp && !isAdmin
        ? <p className="note">The HeyWorkBot admins switch new businesses on once set-up is done. You can start in watch mode to see what WorkBot would do first.</p>
        : (
          <div className="modes" role="radiogroup" aria-label="How WorkBot works for you">
            {MODES.filter((m) => !(setUp && m.id === "paused")).map((m) => {
              const current = business.status === m.id;
              return (
                <button key={m.id} role="radio" aria-checked={current} className={`mode ${current ? "current" : ""}`} disabled={act.busy || current} onClick={() => set(m.id)}>
                  <strong>{m.title}{current ? " (now)" : ""}</strong>
                  <span>{m.line}</span>
                </button>
              );
            })}
          </div>
        )}
      <ErrorNote message={act.error} />
    </div>
  );
}
