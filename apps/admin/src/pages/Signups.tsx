import { useState } from "react";
import { get } from "../api";
import { previewHtml } from "../emailPreview";
import { Empty, ErrorNote, Loading, Page, useLoad, when } from "../ui";

// The welcome emails one person has been sent (loaded when opened), shown as they looked, with a plain-text view.
function SentEmails({ email }: { email: string }) {
  const { data, error } = useLoad(() => get(`/platform/signups/emails?email=${encodeURIComponent(email)}`), [email]);
  const [dark, setDark] = useState(false);
  if (error) return <ErrorNote message={error} />;
  if (!data) return <Loading />;
  return (
    <div>
      <label className="muted small"><input type="checkbox" checked={dark} onChange={(e) => setDark(e.target.checked)} /> Preview in dark mode</label>
      {(data.emails as any[]).map((m) => (
        <details key={m.step} style={{ marginTop: ".5rem" }}>
          <summary>
            {m.step}. {m.subject} · {m.status === "sent" ? `sent ${when(m.sentAt)}` : m.status === "no_copy" ? "sent (no copy kept: wording shown is today's)" : m.due ? `not sent yet, due ${when(m.due)}` : "not sent yet"}
          </summary>
          <iframe title={m.subject} sandbox="" srcDoc={previewHtml(m.html, dark)} style={{ width: "100%", height: 460, border: "1px solid #DDE3DF", borderRadius: 8, background: dark ? "#000" : "#fff", colorScheme: dark ? "dark" : "light" }} />
          <details><summary>Plain-text version</summary><pre style={{ whiteSpace: "pre-wrap" }}>{m.text}</pre></details>
          {m.providerId && <div className="muted small">Resend id: {m.providerId}</div>}
        </details>
      ))}
    </div>
  );
}

// People who signed up on heyworkbot.com (free trial or the AI cheat sheet), newest first, so the team can
// get in touch and set them up. "Has a business" means the email already belongs to someone on a business.
export function Signups() {
  const { data, error } = useLoad(() => get("/platform/signups"), []);
  const [copied, setCopied] = useState(false);
  if (error) return <ErrorNote message={error} />;
  if (!data) return <Loading />;
  const all: any[] = data.signups;
  const todo = all.filter((s) => !s.hasBusiness);
  const week = all.filter((s) => Date.now() - new Date(s.created_at).getTime() < 7 * 864e5).length;
  // Welcome emails from hello@heyworkbot.com (free-trial sign-ups since 10 Dec 2026; earlier ones and the cheat sheet get none).
  const welcome = (s: any) => s.unsubscribed_at ? " · unsubscribed from welcome emails" : s.welcome_step || s.welcome_next_at ? ` · welcome emails: ${s.welcome_step} of 3 sent` : "";
  const copy = async () => { await navigator.clipboard.writeText(todo.map((s) => s.email).join(", ")); setCopied(true); setTimeout(() => setCopied(false), 2000); };
  return (
    <Page title="Sign-ups" eyebrow="Admin only" actions={todo.length ? <button onClick={copy}>{copied ? "Copied" : `Copy ${todo.length} to set up`}</button> : undefined}>
      <p className="lead">From the website: {all.length} in total, {week} this week, {todo.length} not set up yet. Each one gets 2 weeks free once you&apos;ve set their business up.</p>
      {!all.length ? <Empty>No sign-ups yet.</Empty> : (
        <div className="list">
          {all.map((s) => (
            <div key={s.email} className="row">
              <div>
                <strong>{s.email}</strong>
                <div className="muted small">{when(s.created_at)}{[s.utm_source, s.utm_medium, s.utm_campaign].some(Boolean) ? ` · from ${[s.utm_source, s.utm_medium, s.utm_campaign].filter(Boolean).join(" / ")}` : ""}{s.referred_by ? ` · referred by ${s.referred_by}` : ""}{welcome(s)}</div>
              </div>
              <span className={`pill ${s.hasBusiness ? "good" : "warn"}`}>{s.hasBusiness ? "Has a business" : "To set up"}</span>
              {(s.welcome_step || s.welcome_next_at) ? <details style={{ flexBasis: "100%" }}><summary>Show emails</summary><SentEmails email={s.email} /></details> : null}
            </div>
          ))}
        </div>
      )}
      <p className="muted small">To set someone up: Businesses → Add a business, then add their email under People.</p>
    </Page>
  );
}
