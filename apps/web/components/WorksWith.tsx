import { LOGOS, BY_NAME } from "./logos";

// Which tools HeyWorkBot connects to. Logos are the brands' own marks; we don't claim any partnership.
export function WorksWith() {
  return (
    <section aria-labelledby="works-title" className="flex flex-col gap-6 border-t border-rule py-12 md:py-16">
      <div className="flex flex-col gap-2">
        <h2 id="works-title" className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">Works with what you already use.</h2>
        <p className="m-0 max-w-[680px] text-[17px] text-body">Keep your costs down: connect the tools you already pay for and the free ones you rely on. No big new system to buy, and you can switch any of them off.</p>
      </div>
      <ul className="m-0 flex list-none flex-wrap gap-3 p-0">
        {LOGOS.map((l) => (
          <li key={l.name} className="flex h-[52px] items-center gap-2.5 rounded-xl border border-card-line bg-white px-4 text-[15px] font-medium text-ink">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill={l.colour}><path d={l.path} /></svg>
            {l.name}
          </li>
        ))}
        {BY_NAME.map((n) => (
          <li key={n} className="flex h-[52px] items-center rounded-xl border border-card-line bg-white px-4 text-[15px] font-medium text-ink">{n}</li>
        ))}
      </ul>
    </section>
  );
}
