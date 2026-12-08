// Short and reassuring, with the detail one click away.
export function Trust() {
  return (
    <section aria-labelledby="trust-title" className="flex flex-wrap items-start justify-between gap-6 border-t border-rule py-12 md:py-16">
      <div className="flex max-w-[640px] flex-col gap-3">
        <h2 id="trust-title" className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">Your customers&apos; details stay yours.</h2>
        <p className="m-0 text-[17px] leading-[1.55] text-body">
          Stored in London. The AI never sees phone numbers, email addresses or home addresses. Everyone signs in with two steps, and you can export or erase one person&apos;s data whenever they ask.
        </p>
      </div>
      <a href="/faq#your-data" className="self-center rounded-[10px] border border-button-line bg-white px-[18px] py-3 font-semibold text-ink no-underline">How we look after data</a>
    </section>
  );
}
