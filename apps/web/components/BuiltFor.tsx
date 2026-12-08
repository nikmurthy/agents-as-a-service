import { INDUSTRIES } from "@/lib/industries";

// Links to each industry page, so owners (and search engines) find the one for their line of work.
export function BuiltFor() {
  return (
    <section aria-labelledby="built-title" className="flex flex-col gap-6 border-t border-rule py-12 md:py-16">
      <h2 id="built-title" className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">See how it works in your line of work.</h2>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-4 p-0">
        {INDUSTRIES.map((i) => (
          <li key={i.slug}>
            <a href={`/for/${i.slug}`} className="flex h-full flex-col gap-2 rounded-2xl border border-card-line bg-white p-5 text-ink no-underline hover:border-green hover:text-ink">
              <strong className="text-[18px] leading-snug">{i.name}</strong>
              <span className="text-[14px] text-body">{i.who.slice(0, 3).join(", ")}</span>
              <span className="mt-auto pt-1 text-[14px] font-semibold text-green">How it would work for {i.example.role} →</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="m-0 text-[16px] text-body">New to AI? <a href="/ai-cheat-sheet">Get our free one-page cheat sheet</a>.</p>
    </section>
  );
}
