"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/analytics";

// Up until the end of 4 January 2027 (UK time is UTC in winter). The site is built to plain files, so the dates are
// checked in the visitor's browser: the strip simply never appears once the offer is over.
const ENDS = Date.UTC(2027, 0, 5);

export function QuietFortnight() {
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(Date.now() < ENDS); }, []);
  if (!on) return null;
  return (
    <aside aria-label="Christmas and New Year offer" className="mt-4 flex flex-col gap-3 rounded-[14px] border border-card-line bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="m-0 max-w-[640px] text-[16px] leading-snug text-body">
        <strong className="text-ink">Quiet over Christmas? Get set up now, ready for January.</strong>{" "}
        We&apos;re holding set-up slots from 21 December to 4 January. Join the free trial and tell us which days suit you.
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <a href="#join" onClick={() => track("quiet_fortnight_click", { via: "join" })}
          className="rounded-[10px] bg-green px-[18px] py-3 text-[15px] font-semibold text-white no-underline hover:text-white">
          Book a set-up slot
        </a>
        <a href="mailto:hello@heyworkbot.com?subject=Set-up%20over%20Christmas%20or%20New%20Year&body=Hello%2C%20these%20days%20and%20times%20suit%20me%3A"
          onClick={() => track("quiet_fortnight_click", { via: "email" })} className="text-[15px] font-semibold text-green">
          Or email us your best times
        </a>
      </div>
    </aside>
  );
}
