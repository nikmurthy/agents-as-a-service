import { WaitlistForm } from "./WaitlistForm";

export function FinalCta() {
  return (
    <section aria-labelledby="cta-title" className="on-dark mt-6 mb-16 flex flex-col items-start gap-5 rounded-3xl bg-ink px-6 py-10 text-white sm:px-10 sm:py-14">
      <h2 id="cta-title" className="m-0 max-w-[680px] text-[32px] leading-tight tracking-[-0.02em] sm:text-[40px]">
        Let WorkBot answer. You stay in charge.
      </h2>
      <WaitlistForm tone="dark" />
    </section>
  );
}
