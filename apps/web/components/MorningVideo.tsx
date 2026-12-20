"use client";

import { useEffect, useRef } from "react";

// A 25-second film of a morning with WorkBot (made-up names, stock footage). Plays silently on a loop for visitors
// who haven't asked for less motion; the controls turn the sound on.
export function MorningVideo() {
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      if (reduce.matches) v.pause();
      else v.play().catch(() => {}); // a browser may still refuse; the poster and controls stay
    };
    apply();
    reduce.addEventListener("change", apply);
    return () => reduce.removeEventListener("change", apply);
  }, []);

  return (
    <section aria-labelledby="video-title" className="flex flex-wrap items-center gap-12 border-t border-rule py-12 md:py-16">
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-4">
        <span className="font-mono text-[13px] uppercase tracking-[0.08em] text-green">25 seconds</span>
        <h2 id="video-title" className="m-0 text-[30px] leading-[1.1] tracking-[-0.02em] md:text-[36px]">See a morning with WorkBot</h2>
        <p className="m-0 text-[17px] leading-[1.55] text-body">
          Three enquiries before your first coffee and a job to start at 8. WorkBot drafts each reply in your words,
          and nothing goes out until you say OK.
        </p>
        <p className="m-0 text-[15px] text-muted">Names are made up. Turn the sound on with the controls.</p>
      </div>
      <div className="flex min-w-0 flex-[1_1_280px] justify-center">
        <video
          ref={video}
          className="aspect-[9/16] w-full max-w-[320px] rounded-3xl bg-ink shadow-[0_12px_40px_rgba(15,42,36,0.18)]"
          src="/video/heyworkbot-morning.mp4"
          poster="/video/heyworkbot-morning.jpg"
          muted
          loop
          playsInline
          controls
          preload="metadata"
          aria-label="A 25-second film: a sole trader gets three enquiries before 8am, WorkBot drafts the replies in her words, she approves them, and a visit gets booked."
        />
      </div>
    </section>
  );
}
