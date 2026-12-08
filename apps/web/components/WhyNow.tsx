// The reasoning behind HeyWorkBot: why small businesses can't leave messages until the evening any more.
// No statistics: we only say what owners already know from their own week.
const reasons: { title: string; body: string }[] = [
  { title: "Customers expect a quick answer.", body: "People often message a few businesses and go with whoever replies first. While you're up a ladder or with a client, that's rarely you." },
  { title: "Bigger firms already reply in minutes.", body: "They have office staff, and more and more of them use AI too. Sole traders and small teams are the ones still catching up at 10pm." },
  { title: "You shouldn't need an office to keep up.", body: "WorkBot gives you the front desk without the wage, and you still decide what gets said." },
];

export function WhyNow() {
  return (
    <section aria-labelledby="why-title" className="flex flex-col gap-8 border-t border-rule py-12 md:py-16">
      <div className="flex flex-col gap-2">
        <span className="font-mono text-[13px] uppercase tracking-[0.06em] text-green">Why now</span>
        <h2 id="why-title" className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">Don&apos;t get left behind.</h2>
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
