import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: "How HeyWorkBot uses the email address you give us when you join the waitlist.",
  alternates: { canonical: "/privacy" },
};

/**
 * DRAFT for the owner to review (UK GDPR and PECR). Everything in [square brackets] needs filling in or confirming.
 * Remove the draft banner once it's been checked.
 */

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-10 mb-3 text-[24px] tracking-[-0.02em]">{children}</h2>;
}

export default function Privacy() {
  return (
    <>
      <Header />
      <main id="main" className="max-w-[720px] pt-6 pb-16 text-[17px] leading-[1.6] text-body [&_li]:mb-2 [&_strong]:text-ink">
        <p role="note" className="m-0 mb-8 rounded-[10px] border border-[#E3C77A] bg-[#FFF6DB] px-4 py-3 text-[15px] text-ink">
          <strong>Draft for review.</strong> This notice hasn&apos;t been checked yet. Parts in [square brackets] still need filling in.
        </p>
        <h1 className="m-0 text-[40px] font-bold leading-[1.1] tracking-[-0.03em] text-ink">Privacy notice</h1>
        <p className="mt-3 text-muted">Waitlist for heyworkbot.com · Last updated [DATE]</p>

        <p>
          This notice explains what we do with your details when you join the HeyWorkBot waitlist. We keep it short because
          we collect very little.
        </p>

        <H2>Who we are</H2>
        <p>
          HeyWorkBot is run by <strong>[LEGAL NAME OR COMPANY NAME]</strong>, [ADDRESS]. We are the &ldquo;controller&rdquo;
          of your data, which means we decide how it&apos;s used and we&apos;re responsible for it. [ICO registration number:
          [NUMBER]].
        </p>
        <p>Questions, or want to use your rights? Email <strong>[CONTACT EMAIL]</strong>.</p>

        <H2>What we collect</H2>
        <ul>
          <li><strong>Your email address.</strong></li>
          <li>
            <strong>Which link brought you here</strong>, if the link had a tag on it (for example, that it came from an
            Instagram post). This tells us which of our posts work. It doesn&apos;t identify you.
          </li>
          <li><strong>When you signed up</strong>, as a record that you asked to hear from us.</li>
        </ul>
        <p>We don&apos;t ask for your name, and we don&apos;t buy or rent mailing lists.</p>

        <H2>What we use it for, and why we&apos;re allowed to</H2>
        <p>
          We use your email address only to tell you about HeyWorkBot: when you can start using it, and [if product news
          is planned: occasional news about what we&apos;re building]. We do this because you asked us to, by joining the
          waitlist. In law this is your <strong>consent</strong> (UK GDPR Article 6(1)(a)), and it&apos;s also what the
          Privacy and Electronic Communications Regulations (PECR) require before we send you marketing emails.
        </p>
        <p>
          You can withdraw your consent at any time: use the unsubscribe link in any email we send, or email us. We&apos;ll
          stop straight away.
        </p>

        <H2>Who else handles it</H2>
        <p>We use a small number of companies to run the site. They act only on our instructions:</p>
        <ul>
          <li><strong>Supabase</strong> stores the waitlist, in its London data centre.</li>
          <li><strong>Vercel</strong> hosts this website. Like any web host, it briefly processes your IP address to deliver the page. [Confirm Vercel&apos;s data location and transfer terms.]</li>
          <li><strong>[ANALYTICS TOOL]</strong> counts visits without cookies and without identifying you. [Confirm once chosen.]</li>
          <li><strong>[EMAIL SERVICE]</strong> will send our emails. [Add once chosen.]</li>
        </ul>
        <p>
          [If any of these process data outside the UK: say where, and that it&apos;s protected by UK adequacy
          regulations or the ICO&apos;s International Data Transfer Agreement.] We never sell your data.
        </p>

        <H2>How long we keep it</H2>
        <p>
          Until you unsubscribe or ask us to delete it, or until [12 months] after HeyWorkBot launches if you haven&apos;t
          signed up by then, whichever is sooner. After that we delete it.
        </p>

        <H2>Cookies</H2>
        <p>This site doesn&apos;t use cookies or any other tracking that needs your permission. [Confirm once the analytics tool is chosen.]</p>

        <H2>Your rights</H2>
        <p>Under UK data protection law you can ask us to:</p>
        <ul>
          <li>tell you what we hold about you and give you a copy;</li>
          <li>correct it;</li>
          <li>delete it;</li>
          <li>stop or limit what we do with it; and</li>
          <li>give it to you in a format you can take elsewhere.</li>
        </ul>
        <p>Email <strong>[CONTACT EMAIL]</strong>. It&apos;s free, and we&apos;ll reply within one month.</p>
        <p>
          If you&apos;re unhappy with how we&apos;ve handled your data, please tell us first so we can put it right. You can
          also complain to the Information Commissioner&apos;s Office: <a href="https://ico.org.uk/make-a-complaint/" className="underline">ico.org.uk/make-a-complaint</a>, or 0303 123 1113.
        </p>

        <H2>Changes</H2>
        <p>If we change this notice, we&apos;ll update the date at the top. If the change matters to you, we&apos;ll email you about it first.</p>
      </main>
      <Footer />
    </>
  );
}
