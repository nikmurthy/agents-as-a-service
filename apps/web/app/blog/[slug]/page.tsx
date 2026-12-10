import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { JsonLd, ORG } from "@/components/JsonLd";
import { Blocks, JoinPanel, proseClass } from "@/components/Prose";
import { POSTS, postBySlug } from "@/lib/posts";
import { longDate } from "@/lib/dates";
import { INDUSTRIES } from "@/lib/industries";

export const dynamicParams = false;
export function generateStaticParams() {
  return POSTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const post = postBySlug((await params).slug);
  if (!post) return {};
  return {
    title: post.title,
    description: post.description,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: { type: "article", title: post.title, description: post.description, url: `/blog/${post.slug}`, publishedTime: post.published },
  };
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const post = postBySlug((await params).slug);
  if (!post) notFound();
  const others = POSTS.filter((p) => p.slug !== post.slug).slice(0, 3);
  return (
    <>
      <JsonLd data={{
        "@context": "https://schema.org", "@type": "BlogPosting", headline: post.title, description: post.description,
        datePublished: post.published, dateModified: post.updated ?? post.published, url: `https://heyworkbot.com/blog/${post.slug}`,
        mainEntityOfPage: `https://heyworkbot.com/blog/${post.slug}`, author: ORG, publisher: ORG, inLanguage: "en-GB",
      }} />
      {(() => { const faq = post.body.flatMap((b) => ("faq" in b ? b.faq : [])); return faq.length > 0 && (
        <JsonLd data={{
          "@context": "https://schema.org", "@type": "FAQPage",
          mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
        }} />); })()}
      <Header />
      <main id="main" className="pt-6 pb-16">
        <article className={`max-w-[720px] ${proseClass}`}>
          <a href="/blog" className="text-[15px] no-underline">← All guides</a>
          <h1 className="mt-4 mb-0 text-[36px] font-bold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[40px]">{post.title}</h1>
          <p className="font-mono text-[13px] text-muted">{longDate(post.published)}{post.updated && post.updated !== post.published ? ` · updated ${longDate(post.updated)}` : ""} · {post.readMinutes} min read</p>
          <p className="text-[19px]">{post.description}</p>
          <section aria-labelledby="key-points" className="my-8 rounded-2xl border border-card-line bg-white p-6">
            <h2 id="key-points" className="m-0 text-[13px] font-semibold uppercase tracking-[0.08em] text-green">In short</h2>
            <ul className="mb-0">{post.keyPoints.map((k) => <li key={k}>{k}</li>)}</ul>
          </section>
          <Blocks blocks={post.body} />
          {post.sources && post.sources.length > 0 && (
            <section aria-labelledby="sources" className="mt-10 border-t border-rule pt-6 text-[15px]">
              <h2 id="sources" className="m-0 text-[13px] font-semibold uppercase tracking-[0.08em] text-green">Sources</h2>
              <ul>{post.sources.map((s) => <li key={s.url}><a href={s.url} rel="noopener">{s.label}</a></li>)}</ul>
            </section>
          )}
          {(() => { const ind = INDUSTRIES.find((x) => x.guide === post.slug); return ind && (
            <p className="rounded-2xl border border-card-line bg-white px-5 py-4 text-[16px]">
              <strong>Worked example:</strong> <a href={`/for/${ind.slug}`}>see how HeyWorkBot would work for {ind.example.role}</a>.
            </p>); })()}
          <p className="text-[16px]">New to AI? <a href="/ai-cheat-sheet">Get the free one-page cheat sheet</a>.</p>
          <JoinPanel />
        </article>
        <nav aria-labelledby="more" className="mt-14 border-t border-rule pt-8">
          <h2 id="more" className="m-0 mb-4 text-[22px] tracking-[-0.02em]">More guides</h2>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-4 p-0">
            {others.map((p) => (
              <li key={p.slug}>
                <a href={`/blog/${p.slug}`} className="flex h-full flex-col gap-2 rounded-2xl border border-card-line bg-white p-5 text-ink no-underline hover:border-green hover:text-ink">
                  <strong className="text-[17px] leading-snug">{p.title}</strong>
                  <span className="text-[14px] text-body">{p.readMinutes} min read</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-[15px] text-body">Questions about HeyWorkBot itself? See the <a href="/faq">questions and answers</a>.</p>
        </nav>
      </main>
      <Footer />
    </>
  );
}
