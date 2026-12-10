"use client";

import { useId, useState } from "react";
import { joinWaitlist } from "@/lib/waitlist";
import { track } from "@/lib/analytics";
import { useHumanCheck } from "@/lib/human-check";

type State = "idle" | "sending" | "done" | "invalid" | "human" | "error";

/** Email first, then the cheat sheet. Uses the same list (and consent) as the free-trial sign-up. */
export function CheatSheetForm() {
  const [state, setState] = useState<State>("idle");
  const inputId = useId();
  const check = useHumanCheck("light");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (form.get("company")) { setState("done"); return; } // the hidden field only bots fill in
    setState("sending");
    const r = await joinWaitlist(String(form.get("email") ?? ""), { human: await check.getToken(), from: "cheat_sheet" });
    check.reset();
    setState(r === "joined" ? "done" : r);
    if (r === "joined") track("cheat_sheet_requested"); // counts requests; never the email
  }

  if (state === "done") {
    return (
      <div role="status" className="flex max-w-[540px] flex-col gap-3 rounded-2xl border border-card-line bg-white p-6">
        <p className="m-0 text-[19px] font-semibold text-ink">Here&apos;s your cheat sheet.</p>
        <div className="flex flex-wrap gap-3">
          <a href="/heyworkbot-ai-cheat-sheet.pdf" download className="rounded-[10px] bg-green px-[18px] py-3 font-semibold text-white no-underline hover:text-white">Download the PDF</a>
          <a href="/ai-cheat-sheet/read" className="rounded-[10px] border border-button-line bg-white px-[18px] py-3 font-semibold text-ink no-underline">Read it online</a>
        </div>
        <p className="m-0 text-[14px] text-muted">Fancy letting AI handle your enquiries? <a href="/#join">Try HeyWorkBot free for 2 weeks</a>.</p>
      </div>
    );
  }
  return (
    <div className="flex w-full max-w-[540px] flex-col gap-3">
      <form onSubmit={submit} className="flex flex-wrap gap-2.5">
        <label htmlFor={inputId} className="sr-only">Email address</label>
        <input id={inputId} name="email" type="email" required autoComplete="email" inputMode="email" placeholder="you@yourbusiness.co.uk"
          className="h-[54px] min-w-0 flex-[1_1_274px] rounded-[10px] border border-input-line bg-white px-4 text-[16px] text-ink placeholder:text-muted" />
        <input name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-px w-px opacity-0" />
        <button type="submit" disabled={state === "sending"} className="h-[54px] cursor-pointer rounded-[10px] border-0 bg-green px-[22px] text-[16px] font-semibold text-white disabled:opacity-80">
          {state === "sending" ? "Sending…" : "Get the cheat sheet"}
        </button>
      </form>
      <div ref={check.box} className="empty:hidden" />
      <p role="alert" className="m-0 text-[15px] font-medium text-[#9A2B1F] empty:hidden">
        {state === "invalid" ? "That email address doesn't look right. Could you check it?" : state === "human" ? "We couldn't check you're a person. Please tick the box above, or refresh the page and try again." : state === "error" ? "Something went wrong. Please try again in a moment." : ""}
      </p>
      <p className="m-0 text-[13px] text-muted">
        We&apos;ll also email you now and then about HeyWorkBot. Unsubscribe any time. <a href="/privacy" className="underline">How we use your data</a>
      </p>
    </div>
  );
}
