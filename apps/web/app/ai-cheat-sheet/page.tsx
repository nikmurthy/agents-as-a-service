import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { JsonLd, ORG } from "@/components/JsonLd";
import { CheatSheetForm } from "@/components/CheatSheetForm";

export const metadata: Metadata = {
  title: "Free cheat sheet: how to use AI in your small business",
  description: "A free one-page guide for UK sole traders and small teams: what to hand to AI and what to keep, five prompts to copy, five safety rules and how to start this week.",
  alternates: { canonical: "/ai-cheat-sheet" },
  openGraph: { title: "Free cheat sheet: how to use AI in your small business", url: "/ai-cheat-sheet" },
};

const inside = [
  ["A traffic-light guide", "What to let AI do, what it drafts for you to check, and what stays with you."],
  ["Five prompts to copy", "Reply to an enquiry, chase a quote, answer a common question, ask for a review, tidy up your prices."],
  ["Five rules to stay safe", "Customer data, checking facts, and UK GDPR in plain English."],
  ["A start-this-week list", "Five small steps, no tech skills needed."],
];

export default function CheatSheetLanding() {
  return (
    <>
      <JsonLd data={{
        "@context": "https://schema.org", "@type": "DigitalDocument", name: "How to use AI in your business: the cheat sheet",
        description: "A one-page guide to using AI safely in a small UK business.", url: "https://heyworkbot.com/ai-cheat-sheet",
        isAccessibleForFree: true, inLanguage: "en-GB", publisher: ORG, encodingFormat: "application/pdf",
      }} />
      <Header />
      <main id="main" className="pb-16">
        <section className="grid items-start gap-10 pt-6 pb-12 md:grid-cols-[1.2fr_1fr] md:pt-10">
          <div className="flex flex-col gap-5">
            <span className="text-[13px] font-semibold uppercase tracking-[0.08em] text-green">Free cheat sheet</span>
            <h1 className="m-0 text-[38px] font-bold leading-[1.06] tracking-[-0.03em] md:text-[52px]">How to use AI in your business, on one page.</h1>
            <p className="m-0 max-w-[600px] text-[19px] leading-normal text-body">Not sure where AI fits, or worried about getting it wrong? This plain-English cheat sheet shows what to hand over, what to keep, and how to start this week. Made for sole traders and small teams.</p>
            <CheatSheetForm />
          </div>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {inside.map(([t, d], n) => (
              <li key={t} className="flex gap-4 rounded-2xl border border-card-line bg-white p-5">
                <span className="font-mono text-[13px] leading-[1.9] text-green">{String(n + 1).padStart(2, "0")}</span>
                <span><strong className="block text-[17px] text-ink">{t}</strong><span className="text-[15px] text-body">{d}</span></span>
              </li>
            ))}
          </ul>
        </section>
        <p className="m-0 max-w-[680px] text-[16px] text-body">Want to go further? Read our <a href="/blog">guides for small businesses</a>, or see <a href="/for">how HeyWorkBot works in your line of work</a>.</p>
      </main>
      <Footer />
    </>
  );
}
