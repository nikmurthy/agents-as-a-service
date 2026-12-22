import { Photo } from "./Photo";

// The problem, as owners describe it. No statistics: we only say what they already know from their own week.
const reasons: { title: string; body: string }[] = [
  { title: "Customers expect a quick answer.", body: "People often message a few businesses and go with whoever replies first." },
  { title: "Nobody wants a robot reply.", body: "Each answer is written for that enquiry, in your words, from your prices and your free times." },
  { title: "You still decide what gets said.", body: "Routine replies wait for your OK. Complaints and anything tricky come straight to you." },
];

export function WhyNow() {
  return (
    <section aria-labelledby="why-title" className="grid items-center gap-10 border-t border-rule py-12 md:py-16 lg:grid-cols-2 lg:gap-12">
      <div className="flex flex-col gap-6 max-lg:order-2">
        <h2 id="why-title" className="m-0 text-[30px] leading-[1.1] tracking-[-0.02em] md:text-[36px]">Hands full, phone buzzing? <span className="block text-green">You cut. We reply.</span></h2>
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {reasons.map((r) => (
            <li key={r.title} className="flex flex-col gap-1 border-t border-rule pt-4">
              <h3 className="m-0 text-[18px] leading-snug text-ink">{r.title}</h3>
              <p className="m-0 text-[16px] leading-normal text-body">{r.body}</p>
            </li>
          ))}
        </ul>
        <p className="m-0 text-[16px] text-body">Not a barber? It&apos;s the same up a ladder, under a sink or behind the counter.</p>
      </div>
      <Photo src="/photos/barber.jpg" width={1010} height={758} alt="A barber with a tattooed neck, seen from behind through a ring light as he cuts a customer's hair"
        className="aspect-[5/4] rounded-3xl" bubbles={["Are you free today?", "Yes! 2:30 or 4:00, which suits?"]} />
    </section>
  );
}
