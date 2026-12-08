import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { JsonLd, ORG } from "@/components/JsonLd";
import { FinalCta } from "@/components/FinalCta";
import { INDUSTRIES } from "@/lib/industries";

export const metadata: Metadata = {
  title: "Who HeyWorkBot is for",
  description: "HeyWorkBot is an AI front office for UK sole traders and small teams: trades and home services, health practitioners, salons and beauty, and professional services.",
  alternates: { canonical: "/for" },
};

export default function WhoItsFor() {
  return (
    <>
      <JsonLd data={{
        "@context": "https://schema.org", "@type": "CollectionPage", name: "Who HeyWorkBot is for", url: "https://heyworkbot.com/for", publisher: ORG,
        hasPart: INDUSTRIES.map((i) => ({ "@type": "WebPage", name: i.title, url: `https://heyworkbot.com/for/${i.slug}` })),
      }} />
      <Header />
      <main id="main">
        <section className="flex flex-col gap-4 pt-6 pb-10">
          <span className="text-[13px] font-semibold uppercase tracking-[0.08em] text-green">Who it&apos;s for</span>
          <h1 className="m-0 max-w-[820px] text-[40px] font-bold leading-[1.08] tracking-[-0.03em] md:text-[52px]">Built for people who&apos;d rather be doing the work.</h1>
          <p className="m-0 max-w-[680px] text-[19px] text-body">Sole traders and small teams who get enquiries by message and can&apos;t always answer them. Pick your line of work to see how it would work for you.</p>
        </section>
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-4 p-0 pb-12">
          {INDUSTRIES.map((i) => (
            <li key={i.slug}>
              <a href={`/for/${i.slug}`} className="flex h-full flex-col gap-3 rounded-2xl border border-card-line bg-white p-6 text-ink no-underline hover:border-green hover:text-ink">
                <strong className="text-[21px] leading-snug">{i.name}</strong>
                <span className="text-[15px] text-body">{i.who.slice(0, 4).join(", ")} and more.</span>
                <span className="mt-auto text-[15px] font-semibold text-green">See how it would work for {i.example.role} →</span>
              </a>
            </li>
          ))}
        </ul>
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
