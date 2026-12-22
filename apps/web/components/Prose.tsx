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
        if ("h3" in b) return <h3 key={i} className="mt-7 mb-2 text-[19px] leading-snug tracking-[-0.01em] text-ink">{b.h3}</h3>;
        if ("faq" in b) return (
          <section key={i} aria-labelledby={`faq-${i}`}>
            <H2 id={`faq-${i}`}>Questions people ask</H2>
            {b.faq.map((f) => (
              <div key={f.q}>
                <h3 className="mt-6 mb-1 text-[18px] leading-snug text-ink">{f.q}</h3>
                <p className="mt-1">{f.a}</p>
              </div>
            ))}
          </section>
        );
        if ("p" in b) return <p key={i}>{b.p}</p>;
        if ("list" in b) return <ul key={i}>{b.list.map((x) => <li key={x}>{x}</li>)}</ul>;
        if ("cta" in b) return (
          <div key={i} className="my-6 flex flex-col items-start gap-3 rounded-2xl border border-card-line bg-white p-5">
            <p className="!m-0 text-[17px] text-ink">{b.cta.text}</p>
            <a href={b.cta.url} rel="noopener" className="rounded-[10px] bg-ink px-[18px] py-3 font-semibold text-white no-underline hover:text-white">{b.cta.label}</a>
          </div>
        );
        if ("table" in b) return (
          <div key={i} role="region" aria-label={b.table.caption} tabIndex={0} className="my-5 overflow-x-auto rounded-2xl border border-card-line bg-white">
            <table className="w-full min-w-[560px] border-collapse text-left text-[15px] leading-normal">
              <thead><tr>{b.table.head.map((h, n) => h
                ? <th key={n} scope="col" className="px-4 py-3 align-top text-ink">{h}</th>
                : <td key={n} />)}</tr></thead>
              <tbody>{b.table.rows.map((r) => (
                <tr key={r[0]} className="border-t border-card-line">
                  <th scope="row" className="w-[22%] px-4 py-3 align-top font-semibold text-ink">{r[0]}</th>
                  {r.slice(1).map((c, n) => <td key={n} className="px-4 py-3 align-top">{c}</td>)}
                </tr>
              ))}</tbody>
            </table>
          </div>
        );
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
      <p className="m-0 text-[24px] font-bold leading-tight tracking-[-0.02em]">You do the work you love. Your AI team does the admin.</p>
      <p className="m-0 text-[16px] text-on-dark">Free for 2 weeks, up to 20 enquiries. No card needed.</p>
      <a href="/#join" className="mt-2 rounded-[10px] bg-mint px-[18px] py-3 font-semibold text-ink no-underline hover:text-ink">Join free</a>
    </aside>
  );
}
