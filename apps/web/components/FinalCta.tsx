import { WaitlistForm } from "./WaitlistForm";

export function FinalCta() {
  return (
    <section aria-labelledby="cta-title" className="on-dark mt-6 mb-16 flex flex-col items-start gap-5 rounded-3xl bg-ink px-6 py-10 text-white sm:px-10 sm:py-14">
      <h2 id="cta-title" className="m-0 max-w-[680px] text-[32px] leading-tight tracking-[-0.02em] sm:text-[40px]">
        Try it free on your next 5 enquiries.
      </h2>
      <p className="m-0 max-w-[600px] text-[17px] text-on-dark">Only let it see what you choose. Nothing goes out without your OK. No card needed.</p>
      <WaitlistForm tone="dark" />
    </section>
  );
}
