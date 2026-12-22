import { Photo } from "./Photo";

// Why one central record matters, in short. The long version is the guide linked at the end.
const reasons: { title: string; body: string }[] = [
  { title: "Look once, not in three places.", body: "A customer says “you told me Tuesday”. You can see what was said, when and why." },
  { title: "Fix a mistake at the source.", body: "If a reply used an old price, the record shows it. Change the price and later replies use the new one." },
  { title: "Know how the week went.", body: "See what came in, what was answered and what's still waiting for you." },
];

export function Record() {
  return (
    <section aria-labelledby="record-title" className="grid items-center gap-10 border-t border-rule py-12 md:py-16 lg:grid-cols-2 lg:gap-12">
      <Photo src="/photos/kitchen.jpg" width={1010} height={758} alt="A woman laughing as she slices a grapefruit in a bright kitchen"
        className="aspect-[5/4] rounded-3xl" bubbles={["What did we tell Sarah?", "Tuesday at 9. You approved it at 07:50."]} />
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3">
          <h2 id="record-title" className="m-0 text-[30px] leading-[1.1] tracking-[-0.02em] md:text-[36px]">Automate the admin. <span className="block text-green">Focus on the person.</span></h2>
          <p className="m-0 text-[17px] leading-normal text-body">Everything your assistants do goes into one central record. It&apos;s your name on the messages, so you can check every one.</p>
        </div>
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {reasons.map((r) => (
            <li key={r.title} className="flex flex-col gap-1 border-t border-rule pt-4">
              <h3 className="m-0 text-[18px] leading-snug text-ink">{r.title}</h3>
              <p className="m-0 text-[16px] leading-normal text-body">{r.body}</p>
            </li>
          ))}
        </ul>
        <p className="m-0 text-[16px] text-body">Already use an AI assistant? <a href="/blog/heyworkbot-vs-ai-assistant">See how HeyWorkBot compares</a>.</p>
      </div>
    </section>
  );
}
