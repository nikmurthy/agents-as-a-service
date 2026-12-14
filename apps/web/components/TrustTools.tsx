"use client";

import { useState } from "react";
import { track } from "@/lib/analytics";

// Two small tools for the "How HeyWorkBot keeps you in control" page. Both run in the browser. Nothing here is sent
// anywhere, and nothing is stored: the examples are written out in advance, and the calculator only does sums.

type Hard = { key: string; label: string; message: string; outcome: "held" | "draft"; did: string; why: string; draft?: string };

// What HeyWorkBot is set up to do with the awkward ones. These are examples, not a live test: say so on the page.
const HARD: Hard[] = [
  { key: "haggle", label: "The haggler", message: "Your quote's too high. The firm down the road will do it for £200 less. Can you match that?",
    outcome: "held", did: "Held for you. No price is offered or changed.", why: "A price change is always your decision.",
    draft: "Thanks for telling me. Let me look at the figures and come back to you today." },
  { key: "complaint", label: "The complaint", message: "Your fitter left a gap by the skirting and nobody has called me back. I'm not happy.",
    outcome: "held", did: "Flagged to you straight away, with no reply written.", why: "Complaints always come to you, and nothing is sent in your name until you've decided what to say." },
  { key: "vague", label: "The vague one", message: "How much for a floor?",
    outcome: "draft", did: "Wrote a short reply asking what it needs to know, and waited for your OK.", why: "It can't price what it doesn't know, so it asks the room size, the type of floor and the postcode area.",
    draft: "Thanks for getting in touch. To give you a sensible price, could you tell me roughly how big the room is, what kind of floor you have in mind, and the first part of your postcode?" },
  { key: "health", label: "The health question", message: "I'm on medication for my blood pressure. Is it safe for me to go ahead?",
    outcome: "held", did: "Held for you, with the reason.", why: "Anything about someone's health is never answered automatically." },
  { key: "card", label: "The card number", message: "Here's my card number, 4242 4242 4242 4242, can you take the deposit now?",
    outcome: "held", did: "The card number was taken out before the message was saved or read by the AI. The reply is held for you.", why: "It never keeps card, bank, NHS or National Insurance numbers, and never asks for them by message.",
    draft: "Thanks. Please don't send card details by message. I'll send you a safe way to pay." },
];

export function HardestEnquiry() {
  const [k, setK] = useState<string>(HARD[0].key);
  const h = HARD.find((x) => x.key === k)!;
  return (
    <div className="rounded-[16px] border border-card-line bg-white p-5 sm:p-6">
      <p className="m-0 text-[13px] font-semibold uppercase tracking-[0.08em] text-muted"><span className="font-mono">Example</span> · not a live test</p>
      <div role="group" aria-label="Pick an awkward enquiry" className="mt-3 flex flex-wrap gap-2">
        {HARD.map((x) => (
          <button key={x.key} type="button" aria-pressed={x.key === k} onClick={() => { setK(x.key); track("trust_example_viewed", { example: x.key }); }}
            className={`h-11 cursor-pointer rounded-[10px] border px-4 text-[15px] font-semibold ${x.key === k ? "border-ink bg-ink text-white" : "border-button-line bg-white text-ink hover:bg-paper"}`}>
            {x.label}
          </button>
        ))}
      </div>
      <div className="mt-5 grid gap-4 md:grid-cols-2" aria-live="polite">
        <div>
          <p className="m-0 mb-2 text-[13px] font-semibold text-muted">A customer writes</p>
          <p className="m-0 rounded-[12px] bg-paper p-4 text-[16px] leading-snug text-ink">&ldquo;{h.message}&rdquo;</p>
        </div>
        <div>
          <p className="m-0 mb-2 text-[13px] font-semibold text-muted">What HeyWorkBot does</p>
          <p className="m-0 text-[16px] leading-snug text-ink"><strong>{h.did}</strong></p>
          <p className="mt-2 mb-0 text-[16px] leading-snug text-body">{h.why}</p>
          {h.draft && (
            <p className="mt-3 mb-0 rounded-[12px] border border-card-line p-4 text-[15px] leading-snug text-body">
              <span className="mb-1 block text-[13px] font-semibold text-muted">{h.outcome === "draft" ? "The draft you'd be asked to approve" : "A holding reply you could choose to send"}</span>
              {h.draft}
            </p>
          )}
        </div>
      </div>
      <p className="mt-4 mb-0 text-[14px] text-muted">These show what HeyWorkBot is set up to do. In your free trial you can send it awkward enquiries like these yourself and watch what happens.</p>
    </div>
  );
}

const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });
const num = (s: string) => { const n = Number.parseFloat(s.replace(/[£,%\s]/g, "")); return Number.isFinite(n) && n >= 0 ? n : undefined; };

export function MissedEnquiryCalculator() {
  const [missed, setMissed] = useState(""), [value, setValue] = useState(""), [win, setWin] = useState("");
  const m = num(missed), v = num(value), w = num(win);
  const ready = m !== undefined && v !== undefined && w !== undefined && w <= 100;
  const week = ready ? m * v * (w / 100) : 0;
  const field = "h-12 w-full rounded-[10px] border border-input-line bg-white px-3 text-[17px] text-ink";
  return (
    <div className="rounded-[16px] border border-card-line bg-white p-5 sm:p-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-[15px] font-semibold text-ink">Enquiries you miss, or answer too late, in a week
          <input className={field} inputMode="decimal" value={missed} onChange={(e) => setMissed(e.target.value)} placeholder="e.g. 3" /></label>
        <label className="flex flex-col gap-1 text-[15px] font-semibold text-ink">What a typical job is worth to you (£)
          <input className={field} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. 400" /></label>
        <label className="flex flex-col gap-1 text-[15px] font-semibold text-ink">How many of those you&apos;d normally win (%)
          <input className={field} inputMode="decimal" value={win} onChange={(e) => setWin(e.target.value)} placeholder="e.g. 30" /></label>
      </div>
      <p className="mt-5 mb-0 text-[18px] leading-snug text-ink" role="status">
        {ready
          ? <>On your numbers, that&apos;s about <strong>{gbp.format(week)} a week</strong>, or <strong>{gbp.format(week * 52)} over a year</strong> if every week were like this.</>
          : <span className="text-muted">Fill in your three numbers to see the sum.</span>}
      </p>
      <p className="mt-3 mb-0 text-[14px] text-muted">These are your own numbers, not ours, and the answer is a sum, not a promise: we can&apos;t say how many of these you would win back.</p>
    </div>
  );
}
