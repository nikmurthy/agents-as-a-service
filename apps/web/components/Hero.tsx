import { WaitlistForm } from "./WaitlistForm";

// Opens with the owner's problem, then says what HeyWorkBot is in one line.
export function Hero() {
  return (
    <section className="flex flex-col gap-[22px] pt-10 pb-12 md:pt-16 md:pb-16">
      <span className="text-[13px] font-semibold uppercase tracking-[0.08em] text-green">For sole traders and small teams</span>
      <h1 className="m-0 max-w-[900px] text-[40px] font-bold leading-[1.05] tracking-[-0.03em] sm:text-[52px] md:text-[64px] md:leading-[1.02]">
        You do the work. So who&apos;s answering your messages?
      </h1>
      <p className="m-0 max-w-[620px] text-[19px] leading-normal text-body">
        HeyWorkBot is the AI front office for your business. It answers enquiries, books visits and follows up, the way you would. And it checks with you before anything goes out.
      </p>
      <WaitlistForm tone="light" id="join" />
      <span className="text-[14px] text-muted">Your first 5 enquiries are on us. No card needed.</span>
    </section>
  );
}
