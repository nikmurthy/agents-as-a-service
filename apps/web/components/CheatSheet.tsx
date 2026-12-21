import { CHEAT_SHEET as C } from "@/lib/cheatsheet";

const LIGHT: Record<string, string> = { Green: "#1F7A5C", Amber: "#8F5E0A", Red: "#9A2B1F" };

/** The cheat sheet itself: read online at /ai-cheat-sheet/read, and printed to the PDF. */
export function CheatSheet() {
  return (
    <article className="cheat flex flex-col gap-6 text-body">
      <header className="flex flex-col gap-1">
        <span className="text-[13px] font-semibold uppercase tracking-[0.08em] text-green">HeyWorkBot cheat sheet</span>
        <h1 className="m-0 text-[34px] font-bold leading-[1.1] tracking-[-0.03em] text-ink">{C.title}</h1>
        <p className="m-0 text-[17px]">{C.subtitle}</p>
      </header>
      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-[20px] text-ink">1. What to hand to AI</h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-3">
          {C.lights.map((l) => (
            <div key={l.colour} className="rounded-xl border border-card-line bg-white p-4" style={{ borderTop: `4px solid ${LIGHT[l.colour]}` }}>
              <strong className="text-[15px]" style={{ color: LIGHT[l.colour] }}>{l.colour}: {l.label}</strong>
              <ul className="mt-2 mb-0 list-disc pl-5 text-[14px] leading-snug">{l.items.map((x) => <li key={x} className="mb-1">{x}</li>)}</ul>
            </div>
          ))}
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-[20px] text-ink">2. Five prompts to copy</h2>
        <div className="rounded-xl border border-card-line bg-white p-4 text-[14px] leading-snug">
          <strong className="text-ink">{C.promptsIntro.heading}</strong>
          <ol className="mt-2 mb-2 list-decimal pl-5">{C.promptsIntro.steps.map((x) => <li key={x} className="mb-1">{x}</li>)}</ol>
          <p className="m-0 mb-2"><a href={C.promptsIntro.try.href} className="font-semibold text-green">{C.promptsIntro.try.label}</a></p>
          <p className="m-0">{C.promptsIntro.note}</p>
        </div>
        <div className="rounded-xl bg-ink p-4 text-[14px] leading-snug text-[#E4EEEA]">
          <strong className="text-mint">{C.hero.heading}</strong>
          <p className="mt-1 mb-2">{C.hero.intro}</p>
          <ul className="m-0 mb-3 list-disc pl-5">{C.hero.points.map((x) => <li key={x} className="mb-1.5">{x}</li>)}</ul>
          <a href="/#join" className="font-semibold text-mint">{C.hero.cta}</a>
        </div>
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {C.prompts.map((p, n) => (
            <li key={p.use} className="rounded-xl border border-card-line bg-white p-4 text-[14px] leading-snug">
              <strong className="text-ink"><span className="font-mono text-green">{String(n + 1).padStart(2, "0")}</span> {p.use}</strong>
              <p className="mt-1 mb-1 text-[13px] text-muted">{p.tryOn}</p>
              <p className="m-0 font-mono text-[13px] text-ink">{p.prompt}</p>
            </li>
          ))}
        </ol>
      </section>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-4">
        <section className="rounded-xl border border-card-line bg-white p-4">
          <h2 className="m-0 text-[20px] text-ink">3. Five rules</h2>
          <ul className="mt-2 mb-0 list-disc pl-5 text-[14px] leading-snug">{C.rules.map((x) => <li key={x} className="mb-1.5">{x}</li>)}</ul>
        </section>
        <section className="rounded-xl border border-card-line bg-white p-4">
          <h2 className="m-0 text-[20px] text-ink">4. Start this week</h2>
          <ol className="mt-2 mb-0 list-decimal pl-5 text-[14px] leading-snug">{C.start.map((x) => <li key={x} className="mb-1.5">{x}</li>)}</ol>
        </section>
      </div>
      <footer className="border-t border-rule pt-3 text-[13px] text-muted">
        heyworkbot.com · HeyWorkBot answers your customer enquiries in your words, and you approve every reply. Try it free for 2 weeks.
      </footer>
    </article>
  );
}
