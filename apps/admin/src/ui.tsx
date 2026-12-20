import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ApiError } from "./api";

export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const run = useCallback(() => {
    setLoading(true);
    load().then((d) => { setData(d); setError(undefined); }).catch((e) => setError(e.message)).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(run, [run]);
  return { data, error, loading, reload: run };
}

export function Page({ title, children, actions, eyebrow }: { title: string; children: ReactNode; actions?: ReactNode; eyebrow?: string }) {
  return (
    <section>
      <div className="page-head"><div className="page-title">{eyebrow && <span className="mono">{eyebrow}</span>}<h1>{title}</h1></div>{actions}</div>
      {children}
    </section>
  );
}

export const Loading = () => <p className="muted">Loading…</p>;
export const ErrorNote = ({ message }: { message?: string }) => (message ? <p className="note error" role="alert">{message}</p> : null);
export const Empty = ({ children }: { children: ReactNode }) => <p className="muted empty">{children}</p>;

/** A small tag for anything only the HeyWorkBot team can see, so it's clear business owners don't. */
export function TeamTag() {
  return <span className="pill team-tag" title="Only the HeyWorkBot team can see this. Business owners and staff can't.">Team only · owners can't see this</span>;
}

export function Card({ title, teamOnly, children }: { title?: string; teamOnly?: boolean; children: ReactNode }) {
  return <div className={teamOnly ? "card team-only" : "card"}>{(title || teamOnly) && <h2>{title}{teamOnly && <> <TeamTag /></>}</h2>}{children}</div>;
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
      {error && <span className="note error">{error}</span>}
    </label>
  );
}

/** Runs an action, showing a busy state and any error. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [field, setField] = useState<string>();
  const [done, setDone] = useState<string>();
  async function run<T>(fn: () => Promise<T>, okMessage?: string): Promise<T | undefined> {
    setBusy(true); setError(undefined); setField(undefined); setDone(undefined);
    try {
      const r = await fn();
      if (okMessage) setDone(okMessage);
      return r;
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError) setField(e.field);
    } finally { setBusy(false); }
  }
  return { busy, error, field, done, run };
}

// Statuses in the owner's words rather than the database's.
const WORDS: Record<string, string> = {
  demo: "Demo",
  pending_approval: "waiting for you", held: "pencilled in", confirmed: "booked", manual: "for you to send", approved: "approved, sending",
  rejected: "not sent", released: "released", expired: "not picked", failed: "didn't send", onboarding: "being set up", watching: "watch only", superseded: "you answered yourself",
};

export function Status({ value }: { value: string }) {
  const tone = { active: "good", sent: "good", confirmed: "good", done: "good", paused: "warn", pending_approval: "warn", held: "warn", onboarding: "warn", watching: "warn", running: "warn",
    failed: "bad", error: "bad", closed: "muted", rejected: "muted", cancelled: "muted", released: "muted", expired: "muted", disconnected: "muted", demo: "warn" }[value] ?? "muted";
  return <span className={`pill ${tone}`}>{WORDS[value] ?? value.replace(/_/g, " ")}</span>;
}

export const when = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

/** Today, the way the landing page writes it: "Tuesday 2 December". */
export const today = () => new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
