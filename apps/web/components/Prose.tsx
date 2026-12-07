import type { Block } from "@/lib/posts";

/** Article text: the same type scale as the privacy notice. */
export const proseClass =
  "text-[17px] leading-[1.65] text-body [&_p]:my-4 [&_ul]:my-4 [&_ul]:list-disc [&_ul]:pl-6 [&_li]:mb-2 [&_strong]:text-ink";

export function H2({ children, id }: { children: React.ReactNode; id?: string }) {
  return <h2 id={id} className="mt-10 mb-3 scroll-mt-4 text-[24px] leading-tight tracking-[-0.02em] text-ink">{children}</h2>;
}

export function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        if ("h2" in b) return <H2 key={i}>{b.h2}</H2>;
        if ("p" in b) return <p key={i}>{b.p}</p>;
        if ("list" in b) return <ul key={i}>{b.list.map((x) => <li key={x}>{x}</li>)}</ul>;
        if ("note" in b) return <p key={i} className="rounded-2xl border border-card-line bg-white px-5 py-4 text-[16px] text-ink">{b.note}</p>;
        return (
          <ol key={i} className="my-5 flex list-none flex-col gap-3 p-0">
            {b.steps.map((s, n) => (
              <li key={s.title} className="flex gap-4 rounded-2xl border border-card-line bg-white p-5">
                <span className="font-mono text-[13px] leading-[1.9] text-green" aria-hidden="true">{String(n + 1).padStart(2, "0")}</span>
                <span><strong className="block text-[17px] text-ink">{s.title}</strong><span className="text-[16px]">{s.body}</span></span>
              </li>
            ))}
          </ol>
        );
      })}
    </>
  );
}

/** A small "join the waitlist" panel for the end of articles, in the landing page's dark style. */
export function JoinPanel() {
  return (
    <aside className="on-dark mt-12 flex flex-col items-start gap-3 rounded-3xl bg-ink px-6 py-8 text-white sm:px-8">
      <p className="m-0 text-[24px] font-bold leading-tight tracking-[-0.02em]">Let WorkBot answer. You stay in charge.</p>
      <p className="m-0 text-[16px] text-on-dark">From £49 a month plus VAT. First five jobs free, no card needed.</p>
      <a href="/#join" className="mt-2 rounded-[10px] bg-mint px-[18px] py-3 font-semibold text-ink no-underline hover:text-ink">Join the waitlist</a>
    </aside>
  );
}
