import { WaitlistForm } from "./WaitlistForm";

// Opens with the owner's problem, then says what HeyWorkBot is in one line.
export function Hero() {
  return (
    <section className="flex flex-col gap-[22px] pt-10 pb-12 md:pt-16 md:pb-16">
      <span className="text-[13px] font-semibold uppercase tracking-[0.08em] text-green">For sole traders and small teams</span>
      <h1 className="m-0 max-w-[900px] text-[40px] font-bold leading-[1.05] tracking-[-0.03em] sm:text-[52px] md:text-[64px] md:leading-[1.02]">
        Flat out day and night?<br />Wish there were two of you?
      </h1>
      <p className="m-0 max-w-[620px] text-[19px] leading-normal text-body">
        We built HeyWorkBot because we wanted our nights back too. You pick the tasks you want help with, and tell it how you&apos;d handle things. #GetYourNightsBack
      </p>
      <WaitlistForm tone="light" id="join" />
      <span className="text-[13px] text-muted">2 weeks free, up to 20 enquiries. We&apos;ll help you set up. No card needed.</span>
    </section>
  );
}
