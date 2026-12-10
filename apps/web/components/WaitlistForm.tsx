"use client";

import { useEffect, useId, useRef, useState } from "react";
import { joinWaitlist, readRef, readUtm } from "@/lib/waitlist";
import { track } from "@/lib/analytics";
import { useHumanCheck } from "@/lib/human-check";

type State = { kind: "idle" } | { kind: "sending" } | { kind: "joined" } | { kind: "problem"; message: string };

const PROBLEMS = {
  invalid: "That email address doesn't look quite right. Could you check it?",
  error: "Sorry, that didn't go through. Please try again in a moment.",
  human: "We couldn't check you're a person. Please tick the box below, or refresh the page and try again.",
};

const SHARE_TEXT = "Thought of you: HeyWorkBot answers customer enquiries the way you would, and checks in with you on anything tricky. There's a 2-week free trial:";

/** heyworkbot.com, tagged so sign-ups from a shared link show up as "share" in the waitlist and visit counts. */
function shareUrl(via: "whatsapp" | "link") {
  return `https://heyworkbot.com/?utm_source=share&utm_medium=${via}&utm_campaign=waitlist`;
}

/** After joining: an easy way to pass HeyWorkBot on to another business owner. Never sends anything by itself. */
function ShareLinks({ dark }: { dark: boolean }) {
  const [copied, setCopied] = useState(false);
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${SHARE_TEXT} ${shareUrl("whatsapp")}`)}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(shareUrl("link"));
      setCopied(true);
      track("waitlist_shared", { via: "link" });
    } catch { /* clipboard blocked: the WhatsApp link still works */ }
  }

  const button = `inline-flex h-11 items-center rounded-[10px] px-4 text-[15px] font-semibold no-underline cursor-pointer ${
    dark ? "border border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white" : "border border-button-line bg-white text-ink hover:bg-paper hover:text-ink"}`;

  return (
    <div className="mt-2 flex flex-col gap-2">
      <p className={`m-0 text-[15px] font-medium ${dark ? "text-on-dark" : "text-ink"}`}>Know another business owner who&apos;d want this?</p>
      <div className="flex flex-wrap gap-2">
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={button}
          onClick={() => track("waitlist_shared", { via: "whatsapp" })}>Share on WhatsApp</a>
        <button type="button" onClick={copy} className={button}>{copied ? "Link copied" : "Copy link"}</button>
      </div>
    </div>
  );
}

/**
 * One of the two sign-up forms ("Start your free trial"; still the waitlist underneath). "light" sits on the page background, "dark" on the ink panel.
 * After joining, a thank-you replaces the form (and gets focus, so screen readers announce it).
 */
export function WaitlistForm({ tone, id }: { tone: "light" | "dark"; id?: string }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const inputId = useId();
  const noteId = useId();
  const thanks = useRef<HTMLDivElement>(null);
  const dark = tone === "dark";
  const check = useHumanCheck(tone);

  useEffect(() => { if (state.kind === "joined") thanks.current?.focus(); }, [state.kind]);
  // Remember a referral code or campaign tags from the link they arrived on, in case they look around first.
  useEffect(() => { readRef(); readUtm(); }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (form.get("company")) { setState({ kind: "joined" }); return; } // the hidden field only bots fill in
    setState({ kind: "sending" });
    const r = await joinWaitlist(String(form.get("email") ?? ""), { human: await check.getToken() });
    check.reset();
    setState(r === "joined" ? { kind: "joined" } : { kind: "problem", message: PROBLEMS[r] });
    if (r === "joined") track("waitlist_joined", { form: tone, ...readUtm() }); // counts sign-ups; never the email
  }

  const consent = (
    <p className={`m-0 text-[13px] leading-normal ${dark ? "text-on-dark-muted" : "text-muted"}`}>
      We&apos;ll only use your email to tell you about HeyWorkBot. Unsubscribe any time.{" "}
      <a href="/privacy" className={dark ? "text-mint underline hover:text-white" : "underline"}>How we use your data</a>
    </p>
  );

  if (state.kind === "joined") {
    return (
      <div id={id} ref={thanks} tabIndex={-1} role="status"
        className={`flex max-w-[540px] flex-col gap-1.5 rounded-[10px] px-5 py-4 ${dark ? "bg-white/10 text-white" : "border border-card-line bg-white text-ink"}`}>
        <p className="m-0 text-[18px] font-semibold">You&apos;re signed up for your free trial.</p>
        <p className={`m-0 text-[15px] leading-normal ${dark ? "text-on-dark" : "text-body"}`}>
          We set each business up personally, so we&apos;ll email you to arrange a time. Your 2 weeks start once you&apos;re set up. If you&apos;d already signed up, you&apos;re still on the list: there&apos;s nothing else to do.
        </p>
        <ShareLinks dark={dark} />
      </div>
    );
  }

  const sending = state.kind === "sending";
  return (
    <div className={`flex w-full flex-col gap-3 ${dark ? "max-w-[520px]" : "max-w-[540px]"}`}>
      <form id={id} onSubmit={submit} noValidate={false} className="flex flex-wrap gap-2.5" aria-describedby={noteId}>
        <label htmlFor={inputId} className="sr-only">Email address</label>
        <input
          id={inputId} name="email" type="email" required autoComplete="email" inputMode="email"
          placeholder="you@yourbusiness.co.uk"
          aria-invalid={state.kind === "problem" || undefined}
          className={`min-w-0 flex-[1_1_274px] rounded-[10px] bg-white px-4 text-[16px] text-ink placeholder:text-muted ${dark ? "h-[52px] border-0" : "h-[54px] border border-input-line"}`}
        />
        {/* Hidden from people; bots that fill in every field give themselves away. */}
        <input name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-px w-px opacity-0" />
        <button type="submit" disabled={sending}
          className={`h-[52px] cursor-pointer rounded-[10px] border-0 px-[22px] text-[16px] disabled:cursor-wait disabled:opacity-80 ${dark ? "bg-mint font-bold text-ink" : "bg-green font-semibold text-white"}`}>
          {sending ? "Signing you up…" : "Start your free trial"}
        </button>
      </form>
      <div id={noteId} className="flex flex-col gap-2">
        {/* The human check: invisible unless Cloudflare needs a tick. */}
        <div ref={check.box} className="empty:hidden" />
        <p role="alert" className={`m-0 text-[15px] font-medium empty:hidden ${dark ? "text-mint" : "text-[#9A2B1F]"}`}>
          {state.kind === "problem" ? state.message : ""}
        </p>
        {consent}
      </div>
    </div>
  );
}
