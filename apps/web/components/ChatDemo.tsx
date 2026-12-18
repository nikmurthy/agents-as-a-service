// What a morning with WorkBot looks like: an example conversation in the HeyWorkBot app, not a real customer.
const lines: { who: "bot" | "you"; text: string; time: string; done?: string }[] = [
  { who: "bot", time: "07:42", text: "New enquiry from Sarah on your website: kitchen floor, about 14m². I've asked for photos and written a price range from your rates. Send it?" },
  { who: "you", time: "07:50", text: "Yes, and offer her Tuesday at 9." },
  { who: "bot", time: "07:50", text: "Sent. I've pencilled in Tuesday 9am in your calendar while she decides.", done: "Reply sent · time held" },
  { who: "bot", time: "08:31", text: "Sarah took Tuesday 9am. It's booked." , done: "Booked" },
  { who: "bot", time: "09:15", text: "Mark hasn't answered the bathroom quote from last week. Here's a friendly nudge in your words. Send?" },
  { who: "you", time: "09:20", text: "Go for it." },
  { who: "bot", time: "09:20", text: "Done. And the Patels' job finished yesterday, so I've asked them how it went, with your review link.", done: "Follow-up sent · feedback asked" },
  { who: "bot", time: "11:02", text: "One for you: Mrs Hughes isn't happy with a grout line. I haven't replied. There's a draft waiting if you want it.", done: "Needs you" },
];

export function ChatDemo() {
  return (
    <section aria-labelledby="demo-title" className="flex flex-wrap items-start gap-12 border-t border-rule py-12 md:py-16">
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-4">
        <h2 id="demo-title" className="m-0 text-[30px] leading-[1.1] tracking-[-0.02em] md:text-[36px]">We built HeyWorkBot to feel like an extra pair of hands</h2>
        <p className="m-0 text-[17px] leading-[1.55] text-body">
          WorkBot works through your enquiries while you&apos;re on the job. It tells you what it&apos;s done, asks before it sends, and leaves the tricky ones to you.
        </p>
        <p className="m-0 text-[15px] text-muted">An example morning. Names are made up.</p>
      </div>
      <figure className="m-0 flex min-w-0 flex-[1_1_480px] flex-col gap-3 rounded-3xl bg-ink p-5 sm:p-7" aria-label="Example conversation with WorkBot">
        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {lines.map((l, i) => (
            <li key={i} className={`flex flex-col gap-1 ${l.who === "you" ? "items-end" : "items-start"}`}>
              <span className="font-mono text-[12px] text-on-dark-muted">{l.who === "you" ? "You" : "WorkBot"} · {l.time}</span>
              <p className={`m-0 max-w-[88%] rounded-2xl px-4 py-3 text-[15px] leading-normal ${l.who === "you" ? "bg-mint text-ink" : "bg-white/10 text-on-dark"}`}>{l.text}</p>
              {l.done && <span className="font-mono text-[12px] text-mint">✓ {l.done}</span>}
            </li>
          ))}
        </ol>
      </figure>
    </section>
  );
}
