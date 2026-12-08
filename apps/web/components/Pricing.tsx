// Prices set by the owner (December 2026). Shown excluding VAT.
const plans = [
  { name: "Starter", price: "£49", jobs: 40, note: "For a sole trader or a quieter month.", dark: false },
  { name: "Busy", price: "£99", jobs: 100, note: "For a busy business or a small team.", dark: true },
];

export function Pricing() {
  return (
    <section id="pricing" className="flex scroll-mt-4 flex-col gap-7 border-t border-rule py-12 md:py-16">
      <div className="flex flex-col gap-2">
        <h2 className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">Start with five jobs on us.</h2>
        <p className="m-0 text-[17px] text-body">
          A job is one whole enquiry conversation, start to finish. Your first five are free. Everything&apos;s included: the AI, your channels and the audit trail.
        </p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-5">
        {plans.map((p) => (
          <div key={p.name} className={`flex flex-col gap-3 rounded-2xl p-7 ${p.dark ? "bg-ink text-white" : "border border-card-line bg-white"}`}>
            <h3 className="m-0 text-[20px]">{p.name}</h3>
            <p className="m-0 text-[36px] font-bold">
              {p.price}
              <span className={`text-[16px] font-medium ${p.dark ? "text-on-dark-muted" : "text-muted"}`}> / month + VAT</span>
            </p>
            <p className={`m-0 font-mono text-[15px] ${p.dark ? "text-mint" : "text-green"}`}>Up to {p.jobs} jobs a month</p>
            <p className={`m-0 leading-normal ${p.dark ? "text-on-dark-muted" : "text-body"}`}>{p.note} Extra jobs are £1 each.</p>
          </div>
        ))}
      </div>
      <p className="m-0 text-[15px] text-body">Larger firm, or have your own AI account? <a href="/#join" className="text-green">Join the waitlist</a> and we&apos;ll talk. Questions first? <a href="/faq" className="text-green">Read the answers</a>.</p>
    </section>
  );
}
