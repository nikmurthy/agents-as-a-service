import { PLANS, PRICE_PENDING } from "@/lib/plans";

/** The price line: the real price once it's set in lib/plans.ts, otherwise a plain "coming soon". */
function Price({ value, mutedClass }: { value: string | null; mutedClass: string }) {
  if (!value) return <p className="m-0 text-[28px] font-bold leading-[1.3]">{PRICE_PENDING}</p>;
  return <p className="m-0 text-[36px] font-bold">{value}<span className={`text-[16px] font-medium ${mutedClass}`}> / month</span></p>;
}

export function Pricing() {
  const jobs = PLANS.aiIncluded.jobsPerMonth;
  return (
    <section id="pricing" className="flex scroll-mt-4 flex-col gap-7 border-t border-rule py-12 md:py-16">
      <div className="flex flex-col gap-2">
        <h2 className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">Two simple plans</h2>
        <p className="m-0 text-[17px] text-body">A job is one whole enquiry conversation, start to finish. Your first five are free.</p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-5">
        <div className="flex flex-col gap-3 rounded-2xl border border-card-line bg-white p-7">
          <h3 className="m-0 text-[20px]">Bring your own model</h3>
          <Price value={PLANS.ownModel.monthly} mutedClass="text-muted" />
          <p className="m-0 leading-normal text-body">Your AI account or self-hosted model. We run the agents, channels and audit trail.</p>
        </div>
        <div className="flex flex-col gap-3 rounded-2xl bg-ink p-7 text-white">
          <h3 className="m-0 text-[20px]">AI included</h3>
          <Price value={PLANS.aiIncluded.monthly} mutedClass="text-on-dark-muted" />
          <p className="m-0 leading-normal text-on-dark-muted">
            {jobs ? `Everything set up for you, up to ${jobs} jobs a month.` : "Everything set up for you, with a monthly allowance of jobs."}
          </p>
        </div>
      </div>
      <p className="m-0 text-[15px] text-muted">People on the waitlist hear the prices first.</p>
    </section>
  );
}
