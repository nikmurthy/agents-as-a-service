// What the owner can hand over, as outcomes. Everything here is something HeyWorkBot does today.
const groups: { title: string; items: string[] }[] = [
  { title: "Enquiries", items: [
    "Every enquiry gets an answer, on the channel it came in on.",
    "Replies sound like you, not a bot.",
    "Prices come from your own rates, as honest ranges.",
    "Photos, sizes and postcodes are asked for up front.",
    "Website forms, email, WhatsApp, Instagram and Facebook land in one inbox.",
    "Checkatrade leads wait for your yes.",
  ] },
  { title: "Bookings and follow-ups", items: [
    "Only real free times are offered.",
    "Nothing gets double-booked.",
    "Times are held in your calendar while the customer chooses.",
    "Quotes that go quiet get one polite nudge.",
    "Finished jobs get a feedback request with your review link.",
    "Goals show how the month is going.",
  ] },
  { title: "You stay in charge", items: [
    "You approve every reply until you decide otherwise.",
    "Replies you always send as written can go by themselves, with spot checks.",
    "Complaints, emergencies and health questions come straight to you.",
    "Friends and family on your WhatsApp are left alone.",
    "Every step is written down, including what you changed.",
    "NHS, bank and card numbers are never stored.",
  ] },
];

const channels = ["Gmail & Outlook", "WhatsApp", "Your website", "Instagram & Facebook", "Trade directories & lead sites", "Google Calendar"];

export function Outcomes() {
  return (
    <section id="what" aria-labelledby="outcomes-title" className="flex scroll-mt-4 flex-col gap-8 border-t border-rule py-12 md:py-16">
      <div className="flex flex-col gap-2">
        <h2 id="outcomes-title" className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">Hand over the busywork.</h2>
        <p className="m-0 max-w-[680px] text-[17px] text-body">Keep the jobs. Let WorkBot keep up with everything around them.</p>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-x-10 gap-y-8">
        {groups.map((g) => (
          <div key={g.title} className="flex flex-col gap-3">
            <h3 className="m-0 font-mono text-[13px] font-medium uppercase tracking-[0.06em] text-green">{g.title}</h3>
            <ul className="m-0 flex list-none flex-col p-0">
              {g.items.map((t) => <li key={t} className="border-t border-card-line py-3 text-[17px] leading-snug text-ink">{t}</li>)}
            </ul>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[14px] text-body">
        <span className="pr-1 font-semibold text-ink" id="works-with">Works with</span>
        <ul className="contents" aria-labelledby="works-with">
          {channels.map((c) => <li key={c} className="list-none rounded-2xl border border-card-line bg-white px-3 py-1.5">{c}</li>)}
        </ul>
      </div>
    </section>
  );
}
