"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/analytics";

// The free online workshop on Wednesday 6 January 2027, 8pm to 9pm (UK time is UTC in winter). As with the Christmas
// strip, the date is checked in the visitor's browser, so this disappears by itself when the workshop ends.
const ENDS = Date.UTC(2027, 0, 6, 21);

export function Workshop() {
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(Date.now() < ENDS); }, []);
  if (!on) return null;
  return (
    <section aria-labelledby="workshop-title" className="on-dark mb-12 flex flex-col gap-6 rounded-3xl bg-ink px-6 py-8 text-white sm:px-10 md:mb-16 md:flex-row md:items-center md:justify-between">
      <div className="flex max-w-[640px] flex-col gap-2">
        <h2 id="workshop-title" className="m-0 text-[28px] leading-tight tracking-[-0.02em]">Watch one built live, free</h2>
        <p className="m-0 text-[17px] leading-normal text-on-dark">
          On Wednesday 6 January, 8pm to 9pm, we&apos;re building an assistant online for one real small business. Want it to
          be yours? Book, then email your website address to hello@heyworkbot.com.
        </p>
      </div>
      <a href="https://www.eventbrite.co.uk/e/2006371185225" rel="noopener" onClick={() => track("workshop_click", { via: "home" })}
        className="shrink-0 self-start rounded-[10px] bg-mint px-[22px] py-3.5 text-[16px] font-bold text-ink no-underline hover:text-ink md:self-center">
        Book your free ticket
      </a>
    </section>
  );
}
