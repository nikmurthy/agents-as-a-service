import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { JsonLd, ORG } from "@/components/JsonLd";
import { FinalCta } from "@/components/FinalCta";
import { INDUSTRIES, industryBySlug } from "@/lib/industries";
import { postBySlug } from "@/lib/posts";

export const dynamicParams = false;
export function generateStaticParams() {
  return INDUSTRIES.map((i) => ({ slug: i.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const i = industryBySlug((await params).slug);
  if (!i) return {};
  return {
    title: i.title,
    description: i.description,
    alternates: { canonical: `/for/${i.slug}` },
    openGraph: { title: i.title, description: i.description, url: `/for/${i.slug}` },
  };
}

export default async function IndustryPage({ params }: { params: Promise<{ slug: string }> }) {
  const i = industryBySlug((await params).slug);
  if (!i) notFound();
  const guide = postBySlug(i.guide);
  const url = `https://heyworkbot.com/for/${i.slug}`;
  return (
    <>
      <JsonLd data={{
        "@context": "https://schema.org", "@type": "WebPage", name: i.title, description: i.description, url, inLanguage: "en-GB", publisher: ORG,
        about: { "@type": "SoftwareApplication", name: "HeyWorkBot", applicationCategory: "BusinessApplication", audience: { "@type": "BusinessAudience", name: i.name } },
        breadcrumb: { "@type": "BreadcrumbList", itemListElement: [
          { "@type": "ListItem", position: 1, name: "Who it's for", item: "https://heyworkbot.com/for" },
          { "@type": "ListItem", position: 2, name: i.name, item: url },
        ] },
      }} />
      <JsonLd data={{
        "@context": "https://schema.org", "@type": "FAQPage", url,
        mainEntity: i.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      }} />
      <Header />
      <main id="main">
        <section className="flex flex-col gap-5 pt-6 pb-12 md:pb-16">
          <a href="/for" className="text-[15px] no-underline">← Who it&apos;s for</a>
          <span className="text-[13px] font-semibold uppercase tracking-[0.08em] text-green">For {i.name.toLowerCase()}</span>
          <h1 className="m-0 max-w-[860px] text-[38px] font-bold leading-[1.06] tracking-[-0.03em] md:text-[54px]">{i.h1}</h1>
          <p className="m-0 max-w-[680px] text-[19px] leading-normal text-body">{i.description}</p>
          <div className="flex flex-wrap items-center gap-4">
            <a href="/#join" className="rounded-[10px] bg-green px-[22px] py-3.5 font-semibold text-white no-underline hover:text-white">Start your free trial</a>
            <span className="text-[14px] text-muted">2 weeks free, up to 20 enquiries. No card needed.</span>
          </div>
          <p className="m-0 text-[15px] text-muted">For {i.who.join(", ").toLowerCase()}.</p>
        </section>

        <section aria-labelledby="problems" className="flex flex-col gap-6 border-t border-rule py-12 md:py-16">
          <h2 id="problems" className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">Sound familiar?</h2>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-4 p-0">
            {i.problems.map((p) => (
              <li key={p.title} className="flex flex-col gap-2 rounded-2xl border border-card-line bg-white p-6">
                <h3 className="m-0 text-[19px] text-ink">{p.title}</h3>
                <p className="m-0 text-[16px] leading-normal text-body">{p.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="helps" className="flex flex-col gap-6 border-t border-rule py-12 md:py-16">
          <h2 id="helps" className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">How WorkBot helps {i.short}</h2>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(320px,100%),1fr))] gap-x-10 p-0">
            {i.helps.map((h) => <li key={h} className="border-t border-card-line py-3 text-[17px] leading-snug text-ink">✓ {h}</li>)}
          </ul>
          <p className="m-0 rounded-2xl bg-white px-5 py-4 text-[16px] text-ink"><strong>Where it stops:</strong> {i.careful}</p>
        </section>

        <section aria-labelledby="example" className="flex flex-col gap-6 border-t border-rule py-12 md:py-16">
          <div className="flex flex-col gap-2">
            <span className="font-mono text-[13px] uppercase tracking-[0.06em] text-green">Worked example</span>
            <h2 id="example" className="m-0 text-[30px] tracking-[-0.02em] md:text-[36px]">Here&apos;s how it would work for {i.example.role}</h2>
            <p className="m-0 max-w-[720px] text-[17px] text-body">Meet {i.example.who}. {i.example.setUp}</p>
          </div>
          <ol className="m-0 flex max-w-[820px] list-none flex-col gap-3 p-0">
            {i.example.day.map((d) => (
              <li key={d.time} className="flex gap-5 rounded-2xl border border-card-line bg-white p-5">
                <span className="font-mono text-[14px] leading-[1.7] text-green">{d.time}</span>
                <span className="text-[16px] leading-normal text-body">{d.what}</span>
              </li>
            ))}
          </ol>
          <p className="m-0 max-w-[720px] text-[17px] font-medium text-ink">{i.example.after}</p>
          <p className="m-0 text-[13px] text-muted">A made-up business, to show how HeyWorkBot works. Not a real customer or real results.</p>
        </section>

        <section aria-labelledby="connects" className="flex flex-col gap-4 border-t border-rule py-12 md:py-16">
          <h2 id="connects" className="m-0 text-[26px] tracking-[-0.02em]">Works with what you already use</h2>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {i.connects.map((c) => <li key={c} className="rounded-xl border border-card-line bg-white px-4 py-2 text-[15px] font-medium text-ink">{c}</li>)}
          </ul>
        </section>

        <section aria-labelledby="faqs" className="flex flex-col gap-4 border-t border-rule py-12 md:py-16">
          <h2 id="faqs" className="m-0 text-[26px] tracking-[-0.02em]">Questions {i.short} ask</h2>
          <div className="flex max-w-[820px] flex-col gap-3">
            {i.faqs.map((f) => (
              <div key={f.q} className="rounded-2xl border border-card-line bg-white px-5 py-4">
                <h3 className="m-0 text-[18px] text-ink">{f.q}</h3>
                <p className="mt-2 mb-0 text-[16px] text-body">{f.a}</p>
              </div>
            ))}
          </div>
          <p className="m-0 text-[16px] text-body">
            {guide && <>Read the guide: <a href={`/blog/${guide.slug}`}>{guide.title}</a>. </>}
            New to AI? <a href="/ai-cheat-sheet">Get the free cheat sheet</a>.
          </p>
        </section>
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
