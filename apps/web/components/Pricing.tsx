// Prices set by the owner (December 2026). Shown excluding VAT. The unit is an enquiry: one whole conversation.
const plans = [
  { name: "Starter", price: "£49", jobs: 40, note: "For a sole trader or a quieter month.", dark: false },
  { name: "Busy", price: "£99", jobs: 100, note: "For a busy business or a small team.", dark: true },
];

export function Pricing() {
  return (
    <section id="pricing" className="flex scroll-mt-4 flex-col gap-7 pt-6 pb-12 md:pb-16">
      <div className="flex flex-col gap-2">
        <h1 className="m-0 text-[36px] font-bold tracking-[-0.03em] md:text-[48px]">Pricing</h1>
        <p className="m-0 text-[17px] text-body">
          You pay for enquiries: one whole conversation with a customer, start to finish, however many messages it takes. Everything&apos;s included: the AI, your channels and the audit trail.
        </p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-5">
        <div className="flex flex-col gap-3 rounded-2xl border-2 border-green bg-white p-7">
          <h3 className="m-0 flex items-center gap-2 text-[20px]">Free trial <span className="rounded-full bg-green px-2.5 py-0.5 text-[12px] font-semibold text-white">Start here</span></h3>
          <p className="m-0 text-[36px] font-bold">
            £0<span className="text-[16px] font-medium text-muted"> for 2 weeks</span>
          </p>
          <p className="m-0 font-mono text-[15px] text-green">Up to 20 enquiries</p>
          <p className="m-0 leading-normal text-body">We set it up with you first, and the 2 weeks start from then. No card needed.</p>
          <a href="/#join" className="mt-auto self-start rounded-[10px] bg-green px-[18px] py-3 font-semibold text-white no-underline hover:text-white">Start your free trial</a>
        </div>
        {plans.map((p) => (
          <div key={p.name} className={`flex flex-col gap-3 rounded-2xl p-7 ${p.dark ? "bg-ink text-white" : "border border-card-line bg-white"}`}>
            <h3 className="m-0 text-[20px]">{p.name}</h3>
            <p className="m-0 text-[36px] font-bold">
              {p.price}
              <span className={`text-[16px] font-medium ${p.dark ? "text-on-dark-muted" : "text-muted"}`}> / month + VAT</span>
            </p>
            <p className={`m-0 font-mono text-[15px] ${p.dark ? "text-mint" : "text-green"}`}>Up to {p.jobs} enquiries a month</p>
            <p className={`m-0 leading-normal ${p.dark ? "text-on-dark-muted" : "text-body"}`}>{p.note} Extra enquiries are £1 each.</p>
          </div>
        ))}
      </div>
      <p className="m-0 text-[13px] text-muted">
        The free trial lasts 14 days from when you&apos;re set up and covers up to 20 enquiries; it ends early if you reach 20. Afterwards, choose a plan to carry on. If you don&apos;t, WorkBot stops and nothing is charged.
      </p>
      <p className="m-0 text-[15px] text-body">Larger firm, or have your own AI account? <a href="/#join" className="text-green">Sign up</a> and we&apos;ll talk. Questions first? <a href="/faq" className="text-green">Read the answers</a>.</p>
    </section>
  );
}
