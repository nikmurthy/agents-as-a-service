import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { JsonLd, ORG } from "@/components/JsonLd";
import { POSTS } from "@/lib/posts";
import { longDate } from "@/lib/dates";

export const metadata: Metadata = {
  title: "Guides for small businesses",
  description: "Plain-English guides for UK sole traders and small teams: answering enquiries, WhatsApp, following up quotes, and using AI safely with customers.",
  alternates: { canonical: "/blog" },
};


export default function Blog() {
  return (
    <>
      <JsonLd data={{
        "@context": "https://schema.org", "@type": "Blog", name: "HeyWorkBot guides", url: "https://heyworkbot.com/blog", publisher: ORG,
        blogPost: POSTS.map((p) => ({ "@type": "BlogPosting", headline: p.title, url: `https://heyworkbot.com/blog/${p.slug}`, datePublished: p.published })),
      }} />
      <Header />
      <main id="main" className="pt-6 pb-16">
        <span className="text-[13px] font-semibold uppercase tracking-[0.08em] text-green">Guides</span>
        <h1 className="mt-3 mb-3 max-w-[760px] text-[40px] font-bold leading-[1.1] tracking-[-0.03em] text-ink">Guides for people who&apos;d rather be doing the work</h1>
        <p className="m-0 max-w-[680px] text-[19px] text-body">Practical, plain-English help with enquiries, bookings and follow-ups for sole traders and small teams in the UK.</p>
        <a href="/ai-cheat-sheet" className="mt-8 flex max-w-[760px] flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink px-6 py-5 text-white no-underline hover:text-white">
          <span><strong className="block text-[19px]">Free: how to use AI in your business, on one page</strong><span className="text-[15px] text-on-dark">What to hand over, what to keep, five prompts to copy.</span></span>
          <span className="rounded-[10px] bg-mint px-4 py-2.5 font-semibold text-ink">Get the cheat sheet</span>
        </a>
        <ul className="mt-10 grid list-none grid-cols-[repeat(auto-fit,minmax(min(340px,100%),1fr))] gap-4 p-0">
          {POSTS.map((p) => (
            <li key={p.slug}>
              <a href={`/blog/${p.slug}`} className="flex h-full flex-col gap-3 rounded-2xl border border-card-line bg-white p-6 text-ink no-underline hover:border-green hover:text-ink">
                <span className="font-mono text-[13px] text-green">{longDate(p.published)} · {p.readMinutes} min read</span>
                <h2 className="m-0 text-[22px] leading-tight tracking-[-0.02em]">{p.title}</h2>
                <p className="m-0 text-[15px] leading-normal text-body">{p.description}</p>
              </a>
            </li>
          ))}
        </ul>
      </main>
      <Footer />
    </>
  );
}
