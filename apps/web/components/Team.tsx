// The core message: a team of assistants with a job each. Only list what each one does today; WhatsApp stays
// "coming soon" until meta-approval is cleared in backlog/gates.json.
const team: { name: string; job: string; soon?: boolean }[] = [
  { name: "Enquiries", job: "Drafts replies to emails and website forms, offers free times from your calendar and follows up quotes that go quiet." },
  { name: "Marketing", job: "Keeps an eye on your reviews and competitors, and drafts posts from photos of your work. You decide what gets published." },
  { name: "WhatsApp", job: "The same help with enquiries, for the messages customers send you on WhatsApp.", soon: true },
];

export function Team() {
  return (
    <section aria-labelledby="team-title" className="flex flex-col gap-8 pb-12 md:pb-16">
      <div className="flex flex-col gap-3">
        <h2 id="team-title" className="m-0 text-[30px] leading-[1.1] tracking-[-0.02em] md:text-[36px]">One AI assistant, or a team?</h2>
        <p className="m-0 max-w-[680px] text-[17px] leading-normal text-body">
          You wouldn&apos;t ask one person to answer every message and run the marketing too. So each HeyWorkBot
          assistant has its own job. Start with one and add another when you&apos;re ready.
        </p>
      </div>
      <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-3">
        {team.map((t) => (
          <li key={t.name} className={`flex flex-col gap-3 rounded-2xl border p-6 ${t.soon ? "border-dashed border-input-line" : "border-card-line bg-white"}`}>
            <h3 className="m-0 flex flex-wrap items-center gap-2.5 text-[21px] tracking-[-0.01em] text-ink">
              {t.name}
              {t.soon && <span className="rounded-full border border-input-line px-2.5 py-0.5 text-[13px] font-medium text-muted">Coming soon</span>}
            </h3>
            <p className="m-0 text-[16px] leading-normal text-body">{t.job}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
