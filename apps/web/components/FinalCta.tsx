import { WaitlistForm } from "./WaitlistForm";

export function FinalCta() {
  return (
    <section aria-labelledby="cta-title" className="on-dark mt-6 mb-16 flex flex-col items-start gap-5 rounded-3xl bg-ink px-6 py-10 text-white sm:px-10 sm:py-14">
      <h2 id="cta-title" className="m-0 max-w-[680px] text-[32px] leading-tight tracking-[-0.02em] sm:text-[40px]">
        Try it free for 2 weeks.
      </h2>
      <p className="m-0 max-w-[600px] text-[17px] text-on-dark">We&apos;ll help you set it up. Only let it see what you choose, and nothing goes out without your OK.</p>
      <WaitlistForm tone="dark" />
      <p className="m-0 text-[13px] text-on-dark-muted">Free for 14 days from when you&apos;re set up, up to 20 enquiries. No card needed. After that, plans start at £49 a month plus VAT: <a href="/pricing" className="text-mint underline hover:text-white">see pricing</a>.</p>
    </section>
  );
}
