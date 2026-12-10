import { useState } from "react";
import { get } from "../api";
import { Empty, ErrorNote, Loading, Page, useLoad, when } from "../ui";

// People who signed up on heyworkbot.com (free trial or the AI cheat sheet), newest first, so the team can
// get in touch and set them up. "Has a business" means the email already belongs to someone on a business.
// Since 10 Dec 2026 each sign-up confirms their email with a 6-digit code; until they do, they're shown as
// "Email not confirmed" and left out of the counts. Earlier sign-ups were never asked for a code.
export function Signups() {
  const { data, error } = useLoad(() => get("/platform/signups"), []);
  const [copied, setCopied] = useState(false);
  if (error) return <ErrorNote message={error} />;
  if (!data) return <Loading />;
  const everyone: any[] = data.signups;
  const unconfirmed = everyone.filter((s) => s.verify_required && !s.verified_at);
  const all = everyone.filter((s) => !(s.verify_required && !s.verified_at));
  const todo = all.filter((s) => !s.hasBusiness);
  const week = all.filter((s) => Date.now() - new Date(s.created_at).getTime() < 7 * 864e5).length;
  const welcome = (s: any) => !s.verified_at ? "" : s.unsubscribed_at ? " · unsubscribed from welcome emails" : ` · welcome emails: ${s.welcome_step} of 3 sent`;
  const copy = async () => { await navigator.clipboard.writeText(todo.map((s) => s.email).join(", ")); setCopied(true); setTimeout(() => setCopied(false), 2000); };
  return (
    <Page title="Sign-ups" eyebrow="Team" actions={todo.length ? <button onClick={copy}>{copied ? "Copied" : `Copy ${todo.length} to set up`}</button> : undefined}>
      <p className="lead">From the website: {all.length} in total, {week} this week, {todo.length} not set up yet{unconfirmed.length ? `, plus ${unconfirmed.length} who haven't typed in their email code` : ""}. Each one gets 2 weeks free once you&apos;ve set their business up.</p>
      {!everyone.length ? <Empty>No sign-ups yet.</Empty> : (
        <div className="list">
          {[...all, ...unconfirmed].map((s) => (
            <div key={s.email} className="row">
              <div>
                <strong>{s.email}</strong>
                <div className="muted small">{when(s.created_at)}{[s.utm_source, s.utm_medium, s.utm_campaign].some(Boolean) ? ` · from ${[s.utm_source, s.utm_medium, s.utm_campaign].filter(Boolean).join(" / ")}` : ""}{s.referred_by ? ` · referred by ${s.referred_by}` : ""}{welcome(s)}</div>
              </div>
              {s.verify_required && !s.verified_at
                ? <span className="pill">Email not confirmed</span>
                : <span className={`pill ${s.hasBusiness ? "good" : "warn"}`}>{s.hasBusiness ? "Has a business" : "To set up"}</span>}
            </div>
          ))}
        </div>
      )}
      <p className="muted small">To set someone up: Businesses → Add a business, then add their email under People.</p>
    </Page>
  );
}
