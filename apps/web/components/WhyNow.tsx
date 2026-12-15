// The reasoning behind HeyWorkBot: why small businesses can't leave messages until the evening any more.
// No statistics: we only say what owners already know from their own week.
const reasons: { title: string; body: string }[] = [
  { title: "Customers expect a quick answer.", body: "People often message a few businesses and go with whoever replies first. While you're up a ladder or with a client, that's rarely you." },
  { title: "Nobody wants a robot reply.", body: "Customers can spot a canned auto-reply. We built this so you can make every answer your own, in your words, the way you'd say it." },
  { title: "Every customer is different.", body: "You choose how it replies: your words, your free times, your rules. Each answer is written for that enquiry, not pasted from a template." },
  { title: "You don't have to do it all yourself.", body: "It keeps on top of your messages while you're busy, and you still decide what gets said." },
];

export function WhyNow() {
  return (
    <section aria-labelledby="why-title" className="flex flex-col gap-8 border-t border-rule py-12 md:py-16">
      <div className="flex flex-col gap-2">
        <span className="font-mono text-[13px] uppercase tracking-[0.06em] text-green">Why now</span>
        <h2 id="why-title" className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">Tired of always feeling like you can&apos;t keep on top of things?</h2>
      </div>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-x-10 gap-y-6 p-0">
        {reasons.map((r) => (
          <li key={r.title} className="flex flex-col gap-2 border-t-2 border-green pt-4">
            <h3 className="m-0 text-[20px] leading-snug text-ink">{r.title}</h3>
            <p className="m-0 text-[16px] leading-normal text-body">{r.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
