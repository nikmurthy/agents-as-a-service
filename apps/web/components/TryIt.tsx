"use client";

import { useId, useState } from "react";
import { track } from "@/lib/analytics";
import { useHumanCheck } from "@/lib/human-check";

type Result =
  | { state: "idle" | "sending" | "invalid" | "human" | "busy" | "error" }
  | { state: "reply"; draft: string }
  | { state: "needs_you"; reason: string };

const MAX = 1500;

/** Paste an enquiry, get a draft. The message goes to the server once to be drafted and is never kept; what you actually sent never leaves this page. */
export function TryIt() {
  const [enquiry, setEnquiry] = useState("");
  const [trade, setTrade] = useState("");
  const [sent, setSent] = useState("");
  const [result, setResult] = useState<Result>({ state: "idle" });
  const [showedSent, setShowedSent] = useState(false);
  const id = useId();
  const check = useHumanCheck("light");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setResult({ state: "sending" });
    setShowedSent(sent.trim().length > 0);
    try {
      const res = await fetch("/try/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enquiry, trade, company: form.get("company"), human: await check.getToken() }),
      });
      check.reset();
      const j = await res.json().catch(() => ({}));
      if (res.ok && j.kind === "reply") { setResult({ state: "reply", draft: j.draft }); track("try_draft_made"); return; }
      if (res.ok && j.kind === "needs_you") { setResult({ state: "needs_you", reason: j.reason }); track("try_needs_you"); return; }
      setResult({ state: j.reason === "invalid" ? "invalid" : j.reason === "human" ? "human" : res.status === 429 ? "busy" : "error" });
    } catch {
      check.reset();
      setResult({ state: "error" });
    }
  }

  const busy = result.state === "sending";
  const box = "w-full rounded-[10px] border border-input-line bg-white p-3 text-[16px] text-ink placeholder:text-muted";
  const message: Record<string, string> = {
    invalid: `Paste the customer's message (at least a sentence, up to ${MAX} characters).`,
    human: "We couldn't check you're a person. Please tick the box above, or refresh the page and try again.",
    busy: "That's a lot of tries for now. Please wait a while and come back.",
    error: "Something went wrong. Please try again in a moment.",
  };

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={submit} className="flex max-w-[760px] flex-col gap-4 rounded-2xl border border-card-line bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-enquiry`} className="text-[15px] font-semibold text-ink">1. The customer&apos;s message</label>
          <textarea id={`${id}-enquiry`} required rows={6} maxLength={MAX} value={enquiry} onChange={(e) => setEnquiry(e.target.value)}
            placeholder="Hi, I'm after a quote to lay vinyl flooring in my kitchen, about 14 square metres. Are you free in the next couple of weeks?" className={box} />
          <p className="m-0 text-[13px] text-muted">
            Leave out names and addresses. We remove phone numbers and email addresses before anything is drafted, and we don&apos;t keep your message or the draft. {enquiry.length}/{MAX}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-trade`} className="text-[15px] font-semibold text-ink">2. What you do <span className="font-normal text-muted">(optional)</span></label>
          <input id={`${id}-trade`} value={trade} maxLength={80} onChange={(e) => setTrade(e.target.value)} placeholder="Floor fitter in Bristol" className={`${box} h-[54px]`} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-sent`} className="text-[15px] font-semibold text-ink">3. What you actually sent <span className="font-normal text-muted">(optional, to compare)</span></label>
          <textarea id={`${id}-sent`} rows={4} maxLength={MAX} value={sent} onChange={(e) => setSent(e.target.value)} className={box} />
          <p className="m-0 text-[13px] text-muted">This stays in your browser. It&apos;s never sent to us.</p>
        </div>
        <input name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-px w-px opacity-0" />
        <div ref={check.box} className="empty:hidden" />
        <button type="submit" disabled={busy} className="h-[54px] cursor-pointer self-start rounded-[10px] border-0 bg-green px-[22px] text-[16px] font-semibold text-white disabled:opacity-80">
          {busy ? "Drafting…" : "Draft the reply"}
        </button>
        <p role="alert" className="m-0 text-[15px] font-medium text-[#9A2B1F] empty:hidden">{message[result.state] ?? ""}</p>
      </form>

      {result.state === "reply" && (
        <section aria-live="polite" className="flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl bg-ink p-5 text-[#E4EEEA]">
              <strong className="text-mint">HeyWorkBot&apos;s draft</strong>
              <p className="mt-2 mb-0 whitespace-pre-wrap text-[16px] leading-snug">{result.draft}</p>
            </div>
            {showedSent && (
              <div className="rounded-2xl border border-card-line bg-white p-5">
                <strong className="text-ink">What you sent</strong>
                <p className="mt-2 mb-0 whitespace-pre-wrap text-[16px] leading-snug text-body">{sent}</p>
              </div>
            )}
          </div>
          <p className="m-0 max-w-[760px] text-[16px] text-body">
            {showedSent ? "Is it close? Quicker? Anything it got wrong? " : "Compare it with what you sent. "}
            This one is a quick demo that knows nothing about your business. HeyWorkBot learns your prices, areas and tone, holds a slot in your diary, and keeps a record of every reply, with nothing sent until you say so.
          </p>
          <a href="/#join" className="self-start rounded-[10px] bg-green px-[18px] py-3 font-semibold text-white no-underline hover:text-white">Try HeyWorkBot free for 2 weeks</a>
        </section>
      )}

      {result.state === "needs_you" && (
        <section aria-live="polite" className="max-w-[760px] rounded-2xl bg-ink p-5 text-[#E4EEEA]">
          <strong className="text-mint">This one is for you</strong>
          <p className="mt-2 mb-2 text-[16px] leading-snug">{result.reason}</p>
          <p className="m-0 text-[15px]">HeyWorkBot doesn&apos;t reply to complaints, emergencies or advice questions. It leaves a note for you instead, so the tricky ones always come to you.</p>
        </section>
      )}
    </div>
  );
}
