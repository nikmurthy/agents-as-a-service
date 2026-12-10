"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * The human check on the sign-up forms (Cloudflare Turnstile). Most people never see it: Cloudflare checks the browser
 * quietly, and only shows a tick box if it isn't sure. The site key comes from the server (/human-check.json); with none
 * set, there's no check and getToken() gives undefined.
 */

type Turnstile = {
  render(el: HTMLElement, o: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
};
declare global { interface Window { turnstile?: Turnstile } }

let keyPromise: Promise<string | undefined> | undefined;
const siteKey = () => (keyPromise ??= fetch("/human-check.json").then((r) => (r.ok ? r.json() : {})).then((j: { siteKey?: string }) => j.siteKey).catch(() => undefined));

let scriptPromise: Promise<Turnstile | undefined> | undefined;
function loadScript(): Promise<Turnstile | undefined> {
  return (scriptPromise ??= new Promise((resolve) => {
    if (window.turnstile) return resolve(window.turnstile);
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => resolve(window.turnstile);
    s.onerror = () => resolve(undefined);
    document.head.appendChild(s);
  }));
}

export function useHumanCheck(theme: "light" | "dark") {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string>(undefined);
  const token = useRef<string>(undefined);
  const waiting = useRef<((t: string | undefined) => void)[]>([]);
  const active = useRef(false);

  useEffect(() => {
    let gone = false;
    (async () => {
      const key = await siteKey();
      if (!key || gone) return;
      active.current = true;
      const ts = await loadScript();
      if (!ts || gone || !box.current) { active.current = false; return; }
      const settle = (t: string | undefined) => { token.current = t; if (t) { waiting.current.forEach((f) => f(t)); waiting.current = []; } };
      widget.current = ts.render(box.current, {
        sitekey: key, theme, appearance: "interaction-only", size: "flexible",
        callback: (t: string) => settle(t),
        "expired-callback": () => settle(undefined),
        "error-callback": () => { settle(undefined); return true; },
      });
    })();
    return () => { gone = true; if (widget.current) window.turnstile?.remove(widget.current); widget.current = undefined; };
  }, [theme]);

  /** The token to send with the form: waits up to 20 seconds for the check to finish. */
  const getToken = useCallback(async (): Promise<string | undefined> => {
    if (token.current) return token.current;
    await siteKey();
    if (!active.current) return undefined;
    return new Promise((resolve) => {
      waiting.current.push(resolve);
      setTimeout(() => resolve(token.current), 20_000);
    });
  }, []);

  /** Each token works once: get a fresh one after sending. */
  const reset = useCallback(() => {
    token.current = undefined;
    if (widget.current) window.turnstile?.reset(widget.current);
  }, []);

  return { box, getToken, reset };
}
