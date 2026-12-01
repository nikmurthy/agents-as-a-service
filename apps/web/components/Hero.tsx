import { WaitlistForm } from "./WaitlistForm";

const bars = [8, 16, 12, 20, 10, 14];

export function Hero() {
  return (
    <section className="flex flex-wrap items-center gap-12 pt-10 pb-16 md:pt-14 md:pb-[72px]">
      <div className="flex min-w-0 flex-[1_1_480px] flex-col gap-[22px]">
        <span className="text-[13px] font-semibold uppercase tracking-[0.08em] text-green">AI agents for one-to-three person businesses</span>
        <h1 className="m-0 text-[40px] font-bold leading-[1.05] tracking-[-0.03em] sm:text-[48px] md:text-[58px] md:leading-[1.03]">
          Handles things the way you would, and checks in when it counts.
        </h1>
        <p className="m-0 max-w-[540px] text-[19px] leading-normal text-body">
          HeyWorkBot picks up how you reply, how you plan your day and what your rules are. Then it gets on with the everyday stuff — and brings you in on anything tricky.
        </p>
        <WaitlistForm tone="light" id="join" />
        <span className="text-[14px] text-muted">First five jobs free. No card needed.</span>
      </div>
      <div className="flex min-w-0 flex-[1_1_436px] flex-col gap-4 rounded-3xl bg-ink p-7 text-white">
        <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-mint">You, from the van</span>
        <p className="m-0 text-[22px] font-semibold leading-[1.3]">&quot;Hey WorkBot, anything I need to deal with this morning?&quot;</p>
        <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-mint">WorkBot</span>
        <p className="m-0 text-[16px] leading-normal text-on-dark">
          Two. A quote for Sarah, written how you&apos;d say it, and Wednesday&apos;s plan — Henleaze first, then Redland. Nine other enquiries answered and three bookings made. It&apos;s all in your audit log.
        </p>
        <div className="flex h-5 items-center gap-1 pt-1" aria-hidden="true">
          {bars.map((h, i) => <span key={i} className="w-1 rounded-sm bg-mint" style={{ height: h }} />)}
        </div>
      </div>
    </section>
  );
}
