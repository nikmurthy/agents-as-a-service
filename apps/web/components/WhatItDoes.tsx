const features = [
  { title: "Sounds like you", body: "It learns your tone from the messages you've already sent: how you say hello, how you talk about price, the words you use. Customers hear from you, not a bot." },
  { title: "Answers every enquiry", body: "Prices, availability, “do you do…?” — answered from your rates and FAQs on whichever channel they used. It handles the back-and-forth, asking for photos and rough sizes so it can give an indicative cost." },
  { title: "Plans work in a sensible order", body: "Groups jobs by area and leaves time to travel. Fits quote visits into your quote day, in a sensible order, and never double-books. You OK the day's plan." },
  { title: "Keeps customers in the loop", body: "Confirmations, a reminder the day before, a heads-up if you're running late, and a thank-you once the job's done." },
  { title: "Chases quotes that go quiet", body: "Polite follow-ups on quotes nobody's answered, so work doesn't slip away while you're busy." },
  { title: "Knows when to hand over", body: "Complaints, awkward questions and anything outside your rules wait for you in your Inbox, with a draft ready." },
];

const channels = ["Gmail & Outlook", "WhatsApp", "Your website", "Instagram & Facebook DMs", "Trade directories & lead sites", "Google Calendar"];

export function WhatItDoes() {
  return (
    <section id="what" className="flex scroll-mt-4 flex-col gap-7 border-t border-rule py-12 md:py-16">
      <div className="flex flex-col gap-2">
        <h2 className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">What WorkBot does</h2>
        <p className="m-0 max-w-[680px] text-[17px] text-body">
          Your front office, without the hire. For each task you choose: let it act alone, draft it for your OK, or pass it straight to you.
        </p>
      </div>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-4 p-0">
        {features.map((f, i) => (
          <li key={f.title} className="flex flex-col gap-2.5 rounded-2xl border border-card-line bg-white p-6">
            <span className="font-mono text-[13px] text-green" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
            <h3 className="m-0 text-[20px]">{f.title}</h3>
            <p className="m-0 text-[15px] leading-normal text-body">{f.body}</p>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2 text-[14px] text-body">
        <span className="pr-1 font-semibold text-ink" id="works-with">Works with</span>
        <ul className="contents" aria-labelledby="works-with">
          {channels.map((c) => (
            <li key={c} className="list-none rounded-2xl border border-card-line bg-white px-3 py-1.5">{c}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
