import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { JsonLd, ORG } from "@/components/JsonLd";
import { H2, JoinPanel, proseClass } from "@/components/Prose";
import { FAQ } from "@/lib/faq";

export const metadata: Metadata = {
  title: "Questions and answers",
  description: "What HeyWorkBot is, who it's for, which channels it works with, what it costs and how it looks after your customers' data.",
  alternates: { canonical: "/faq" },
};

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export default function FaqPage() {
  const all = FAQ.flatMap((g) => g.items);
  return (
    <>
      <JsonLd data={{
        "@context": "https://schema.org", "@type": "FAQPage", url: "https://heyworkbot.com/faq", publisher: ORG,
        mainEntity: all.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a.join("\n\n") } })),
      }} />
      <Header />
      <main id="main" className={`max-w-[720px] pt-6 pb-16 ${proseClass}`}>
        <span className="text-[13px] font-semibold uppercase tracking-[0.08em] text-green">Questions and answers</span>
        <h1 className="mt-3 mb-0 text-[40px] font-bold leading-[1.1] tracking-[-0.03em] text-ink">Everything people ask about HeyWorkBot</h1>
        <p className="text-[19px]">HeyWorkBot is an AI front office for businesses of one to three people. It answers enquiries in your voice, books times and follows up, and checks in with you on anything tricky.</p>
        <nav aria-label="Topics" className="flex flex-wrap gap-2 text-[14px]">
          {FAQ.map((g) => <a key={g.title} href={`#${slug(g.title)}`} className="rounded-2xl border border-card-line bg-white px-3 py-1.5 text-body no-underline">{g.title}</a>)}
        </nav>
        {FAQ.map((g) => (
          <section key={g.title} aria-labelledby={slug(g.title)}>
            <H2 id={slug(g.title)}>{g.title}</H2>
            {g.items.map((f) => (
              <details key={f.q} className="group mb-3 rounded-2xl border border-card-line bg-white px-5 open:pb-1">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[18px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
                  <h3 className="m-0 text-[18px]">{f.q}</h3>
                  <span aria-hidden="true" className="font-mono text-green transition-transform group-open:rotate-45">+</span>
                </summary>
                {f.a.map((p) => <p key={p} className="mt-0 text-[16px]">{p}</p>)}
              </details>
            ))}
          </section>
        ))}
        <p className="mt-10">Still wondering about something? Read our <a href="/blog">guides for small businesses</a>, or join the waitlist and ask us.</p>
        <JoinPanel />
      </main>
      <Footer />
    </>
  );
}
