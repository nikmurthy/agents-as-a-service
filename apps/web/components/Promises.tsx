const promises = [
  { title: "Traceable", body: "Every step recorded and searchable." },
  { title: "Accountable", body: "You decide what it may do alone." },
  { title: "Easy", body: "Talk to it, or open your Inbox. That's it." },
  { title: "Plug and play", body: "Connect your email, WhatsApp and calendar. No AI account or tech know-how needed." },
];

export function Promises() {
  return (
    <section className="flex flex-col gap-7 border-t border-rule py-12 md:py-16">
      <h2 className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">Built on four promises</h2>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-px overflow-hidden rounded-2xl border border-rule bg-rule p-0">
        {promises.map((p) => (
          <li key={p.title} className="flex flex-col gap-2 bg-white p-6">
            <h3 className="m-0 text-[18px]">{p.title}</h3>
            <p className="m-0 text-[15px] leading-normal text-body">{p.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
