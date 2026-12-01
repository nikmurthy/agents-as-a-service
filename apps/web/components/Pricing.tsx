// [PRICE] and [X] stay as placeholders until the owner sets them.
export function Pricing() {
  return (
    <section id="pricing" className="flex scroll-mt-4 flex-col gap-7 border-t border-rule py-12 md:py-16">
      <div className="flex flex-col gap-2">
        <h2 className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">Two simple plans</h2>
        <p className="m-0 text-[17px] text-body">A job is one whole enquiry conversation, start to finish. Your first five are free.</p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-5">
        <div className="flex flex-col gap-3 rounded-2xl border border-card-line bg-white p-7">
          <h3 className="m-0 text-[20px]">Bring your own model</h3>
          <p className="m-0 text-[36px] font-bold">[PRICE]<span className="text-[16px] font-medium text-muted"> / month</span></p>
          <p className="m-0 leading-normal text-body">Your AI account or self-hosted model. We run the agents, channels and audit trail.</p>
        </div>
        <div className="flex flex-col gap-3 rounded-2xl bg-ink p-7 text-white">
          <h3 className="m-0 text-[20px]">AI included</h3>
          <p className="m-0 text-[36px] font-bold">[PRICE]<span className="text-[16px] font-medium text-on-dark-muted"> / month</span></p>
          <p className="m-0 leading-normal text-on-dark-muted">Everything set up for you, up to [X] jobs a month.</p>
        </div>
      </div>
    </section>
  );
}
