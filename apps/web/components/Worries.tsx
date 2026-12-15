// The four things small businesses tell us hold them back, and how HeyWorkBot handles each.
// Every fix here is something the product does today.
const worries: { worry: string; fix: string; how: string }[] = [
  {
    worry: "“I don't trust AI to talk to my customers.”",
    fix: "Nothing goes out without your OK.",
    how: "WorkBot drafts each reply and you approve it with one tap. Every step is written down, including what you changed.",
  },
  {
    worry: "“I don't want AI doing everything.”",
    fix: "Pick only the jobs you want help with.",
    how: "Answering enquiries, booking visits, chasing quotes or asking for reviews: turn on one and leave the rest. Complaints and anything tricky come straight to you.",
  },
  {
    worry: "“I wouldn't know where to start.”",
    fix: "Start with your inbox.",
    how: "Connect your email or WhatsApp and tell WorkBot your prices and hours. It starts drafting replies for you to check. We set businesses up one at a time, so you're not on your own.",
  },
  {
    worry: "“What can the AI actually see?”",
    fix: "Only what it needs.",
    how: "You choose what accounts and data it connects to, and you see a full audit trail of everything it does. It never sees phone numbers, email addresses or home addresses, and NHS, bank and card numbers are never stored. Data stays in London.",
  },
];

export function Worries() {
  return (
    <section id="what" aria-labelledby="worries-title" className="flex scroll-mt-4 flex-col gap-8 border-t border-rule py-12 md:py-16">
      <div className="flex flex-col gap-2">
        <h2 id="worries-title" className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">Not sure about AI? You&apos;re not alone.</h2>
        <p className="m-0 max-w-[680px] text-[17px] text-body">These are the most common worries about AI. We built WorkBot around each one.</p>
      </div>
      <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-4 p-0">
        {worries.map((w, i) => (
          <li key={w.fix} className="flex flex-col gap-3 rounded-2xl border border-card-line bg-white p-6">
            <span className="font-mono text-[13px] text-green">0{i + 1}</span>
            <p className="m-0 text-[16px] italic text-muted">{w.worry}</p>
            <h3 className="m-0 text-[21px] leading-snug tracking-[-0.01em] text-ink">{w.fix}</h3>
            <p className="m-0 text-[16px] leading-normal text-body">{w.how}</p>
          </li>
        ))}
      </ol>
      <p className="m-0 text-[16px] text-body">
        More on how we look after data: <a href="/faq#your-data">read the answers</a>.
      </p>
    </section>
  );
}
