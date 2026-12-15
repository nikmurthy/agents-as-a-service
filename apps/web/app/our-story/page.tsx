import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { H2, JoinPanel, proseClass } from "@/components/Prose";

// The human side: why we built HeyWorkBot. Written by the founders' account; keep it true and plain.
export const metadata: Metadata = {
  title: "Our story",
  description: "Why we built HeyWorkBot: running small businesses with young kids, too little time and too little sleep, and messages piling up.",
  alternates: { canonical: "/our-story" },
};

export default function OurStoryPage() {
  return (
    <>
      <Header />
      <main id="main" className={`max-w-[720px] pt-6 pb-16 ${proseClass}`}>
        <span className="text-[13px] font-semibold uppercase tracking-[0.08em] text-green">Our story</span>
        <h1 className="mt-3 mb-0 text-[40px] font-bold leading-[1.1] tracking-[-0.03em] text-ink">We built HeyWorkBot because we needed it.</h1>
        <p className="text-[19px]">
          We run small businesses ourselves. We&apos;re also parents of young kids. Between the nursery run, the actual
          work and whatever sleep was left, there was never enough time in the day.
        </p>

        <H2>The messages never stopped</H2>
        <p>
          Customer messages came in all day, on email, WhatsApp and website forms. We&apos;d see them between jobs and
          think &ldquo;I&apos;ll answer that properly later&rdquo;. Later usually meant 10pm, tired, with the laptop on
          the sofa. Some replies went out late. Some slipped through altogether.
        </p>
        <p>
          We didn&apos;t want a robot talking to our customers. We wanted help with the busywork: a first draft in our
          words, a free time from the calendar, a nudge for the quote that went quiet. And we wanted to say yes before
          anything went out.
        </p>

        <H2>It wasn&apos;t just us</H2>
        <p>
          So we started building it for ourselves. The more small business owners we spoke to, the clearer it became
          that this wasn&apos;t just our problem. Sole traders and small teams everywhere are doing the work all day and
          the admin all night, while bigger firms have an office to answer the phone.
        </p>

        <H2>Built for businesses that watch every pound</H2>
        <p>
          Like most small businesses, we keep our costs down so we keep more of what we earn. We pay for the one or two
          tools we can&apos;t do without, like email, and use the free version of almost everything else.
        </p>
        <p>
          So HeyWorkBot doesn&apos;t ask you to buy a big new system. It connects to what you already use: Gmail or
          Outlook, a free Google Calendar, WhatsApp, a free Calendly, your website form. If you try a new tool,
          you can connect that too. Every pound you don&apos;t spend on software is profit you keep.
        </p>

        <H2>What we promise</H2>
        <ul>
          <li>You stay in charge. Nothing goes out without your OK until you decide otherwise.</li>
          <li>AI does the busywork, not everything. You choose what it helps with.</li>
          <li>Your customers&apos; details stay private. Messages and contacts are stored in London.</li>
          <li>Plain prices, and 2 weeks free while we help you set up.</li>
        </ul>
        <p>We&apos;d love you to try it, and to hear what would make it more useful for your business.</p>
        <JoinPanel />
      </main>
      <Footer />
    </>
  );
}
