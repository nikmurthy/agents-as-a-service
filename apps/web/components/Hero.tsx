import { Photo } from "./Photo";
import { WaitlistForm } from "./WaitlistForm";

// Opens with the same promise as our social posts: you do the work, a team of assistants does the admin.
export function Hero() {
  return (
    <section className="on-dark mt-2 mb-12 grid overflow-hidden rounded-3xl bg-ink text-white md:mb-16 lg:grid-cols-[1.15fr_1fr]">
      <div className="flex flex-col justify-center gap-5 px-6 py-10 sm:px-10 md:py-14">
        <span className="text-[13px] font-semibold uppercase tracking-[0.08em] text-mint">For sole traders and small teams</span>
        <h1 className="m-0 text-[38px] font-bold leading-[1.05] tracking-[-0.03em] sm:text-[48px] md:text-[54px]">
          You do the work you love. <span className="text-mint">Your AI team does the admin.</span>
        </h1>
        <p className="m-0 max-w-[540px] text-[18px] leading-normal text-on-dark">
          HeyWorkBot is a small team of AI assistants that works from your prices and your rules. They draft, you
          approve, and you get #YourNightsBack.
        </p>
        <WaitlistForm tone="dark" id="join" />
        <span className="text-[13px] text-on-dark-muted">Free for 2 weeks, up to 20 enquiries. We&apos;ll help you set up. No card needed.</span>
      </div>
      <Photo src="/photos/florist.jpg" width={680} height={758} eager alt="A smiling florist arranging pink carnations in her shop"
        className="min-h-[380px] lg:min-h-full" bubbles={["Enquiry reply drafted", "New review: reply suggested"]} ticks />
    </section>
  );
}
