import { LOGOS, BY_NAME, IMAGE_LOGOS } from "./logos";

// Waiting for Meta's approval (meta-approval in backlog/gates.json). Empty this list once it is cleared.
const SOON = ["WhatsApp", "Instagram", "Facebook", "Messenger"];

// Which tools HeyWorkBot connects to. Logos are the brands' own marks; we don't claim any partnership.
export function WorksWith() {
  return (
    <section aria-labelledby="works-title" className="flex flex-col gap-6 border-t border-rule py-12 md:py-16">
      <div className="flex flex-col gap-2">
        <h2 id="works-title" className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">Works with what you already use.</h2>
        <p className="m-0 max-w-[680px] text-[17px] text-body">Keep your costs down: connect the tools you already pay for and the free ones you rely on. No big new system to buy, and you can switch any of them off.</p>
      </div>
      <ToolChips names={[...LOGOS.map((l) => l.name), ...BY_NAME]} />
    </section>
  );
}

/** A row of tools: each with its logo where we have one, otherwise its name alone. */
export function ToolChips({ names }: { names: string[] }) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-3 p-0">
      {[...names.filter((n) => !SOON.includes(n)), ...names.filter((n) => SOON.includes(n))].map((n) => {
        const l = LOGOS.find((x) => x.name === n);
        return (
          <li key={n} className="flex h-[52px] items-center gap-2.5 rounded-xl border border-card-line bg-white px-4 text-[15px] font-medium text-ink">
            {l && <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill={l.colour}><path d={l.path} /></svg>}
            {!l && IMAGE_LOGOS[n] && !IMAGE_LOGOS[n].wordmark && <img src={IMAGE_LOGOS[n].src} alt="" className="h-[22px] w-auto" />}
            {!l && n === "Your website" && (
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="#1F7A5C" strokeWidth="1.8">
                <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
              </svg>
            )}
            {IMAGE_LOGOS[n]?.wordmark ? <img src={IMAGE_LOGOS[n].src} alt={n} className="h-[22px] w-auto" /> : n}
            {SOON.includes(n) && <span className="text-[13px] font-normal text-muted">coming soon</span>}
          </li>
        );
      })}
    </ul>
  );
}
