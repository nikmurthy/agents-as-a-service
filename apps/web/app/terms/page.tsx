import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { COMPANY } from "@/lib/company";

export const metadata: Metadata = {
  title: "Terms for businesses",
  description:
    "The terms between HeyWorkBot and each business that uses it, including how we handle your customers' data as your processor.",
  alternates: { canonical: "/terms" },
};

/**
 * Terms for businesses, including the data processing terms (UK GDPR Article 28), written from what the platform
 * actually does. If the platform changes (a new sub-processor, new retention periods, new prices), update this page
 * in the same change. Business details come from lib/company.ts.
 */

function H2({ children, id }: { children: React.ReactNode; id?: string }) {
  return <h2 id={id} className="mt-10 mb-3 scroll-mt-4 text-[24px] tracking-[-0.02em] text-ink">{children}</h2>;
}

const tableClass =
  "my-4 w-full border-collapse text-[16px] [&_td]:align-top [&_th]:pb-2 [&_th]:pr-4 [&_th]:text-left [&_th]:text-[15px] [&_th]:text-ink [&_td]:border-t [&_td]:border-rule [&_td]:py-3 [&_td]:pr-4";

export default function Terms() {
  const email = <strong>{COMPANY.email}</strong>;
  return (
    <>
      <Header />
      <main id="main" className="max-w-[720px] pt-6 pb-16 text-[17px] leading-[1.6] text-body [&_p]:my-4 [&_ul]:my-4 [&_ul]:list-disc [&_ul]:pl-6 [&_li]:mb-2 [&_strong]:text-ink">
        <h1 className="m-0 text-[40px] font-bold leading-[1.1] tracking-[-0.03em] text-ink">Terms for businesses</h1>
        <p className="mt-3 text-muted">Last updated 9 December 2026</p>

        <p>
          These are the terms between HeyWorkBot and each business that uses it. They include how we look after your
          customers&apos; data. By starting your free trial or a paid plan, you agree to them.
        </p>

        <H2>Who we are and what HeyWorkBot does</H2>
        <p>
          HeyWorkBot is provided by a company registered in {COMPANY.registeredIn}, company number{" "}
          <strong>{COMPANY.number}</strong>. Contact: {email}.
        </p>
        <p>
          HeyWorkBot reads the enquiries your customers send you on the channels you connect, such as email, WhatsApp,
          website forms and trade directories. WorkBot drafts replies in your voice, offers booking times where you&apos;ve
          set that up, and waits for you in your Inbox.
        </p>
        <ul>
          <li>
            Nothing is sent to a customer until you approve it, unless you&apos;ve said yes to WorkBot sending a particular
            kind of reply on its own. Even then it keeps spot checks and tells you each time.
          </li>
          <li>Every decision and every send is recorded in an audit trail you can see.</li>
        </ul>

        <H2 id="data">Your customers&apos; data</H2>
        <p>
          You are the controller of your customers&apos; personal data. We process it only on your instructions, as your
          processor under UK GDPR, and these terms are those instructions. We don&apos;t use your customers&apos; data for
          our own purposes, sell it, or share it with other businesses on HeyWorkBot.
        </p>
        <p>
          <strong>What we process:</strong> customers&apos; names, contact details, the messages they send and the
          replies you send, booking times, and notes about each enquiry. We do this to triage, draft and send replies,
          offer and hold bookings, follow up quotes, and ask for feedback where you&apos;ve switched that on.
        </p>
        <p><strong>How we protect it:</strong></p>
        <ul>
          <li>Each business&apos;s data is kept separate in the database. One business can never see another&apos;s.</li>
          <li>
            Card numbers, bank details, National Insurance and NHS numbers, and dates of birth are removed before a message
            is saved.
          </li>
          <li>
            WorkBot never sees customers&apos; email addresses, phone numbers, street addresses or surnames. It sees their
            first name and postcode area.
          </li>
          <li>Messages about health or about a child are deleted sooner (see How long we keep it).</li>
        </ul>
        <p>
          Anyone at HeyWorkBot who can access your data is bound to keep it confidential. You&apos;re responsible for
          telling your customers how their data is used; there&apos;s suggested wording at the end of this page.
        </p>

        <H2>Testing and improving WorkBot</H2>
        <p>
          To keep WorkBot&apos;s replies accurate, we may re-run past enquiries through new versions of WorkBot before
          releasing them, and compare the results with the replies you approved, edited or rejected. When you reject a
          reply, you can tell us why with one tap, and that reason is used in the same way.
        </p>
        <ul>
          <li>We hide contact details and identifiers first, exactly as WorkBot sees them.</li>
          <li>
            Each test compares WorkBot only with your own decisions, inside your account. Your messages are never shown to
            or used in another business&apos;s account.
          </li>
          <li>Test results record scores, not message text.</li>
          <li>
            What a test uses is deleted on the same schedule as your messages, and when a customer asks for their data to
            be erased.
          </li>
        </ul>
        <p>We don&apos;t use your data to train AI models without your written agreement.</p>

        <H2>Who else handles the data</H2>
        <p>
          You agree that we use these sub-processors. We&apos;ll tell you at least 30 days before adding or changing one,
          and you can object.
        </p>
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr><th>Company</th><th>What it does</th><th>Where</th></tr>
            </thead>
            <tbody>
              <tr><td><strong>Supabase</strong></td><td>Stores your account and messages</td><td>London, UK</td></tr>
              <tr><td><strong>Fly.io</strong></td><td>Runs HeyWorkBot</td><td>London, UK</td></tr>
              <tr>
                <td><strong>Anthropic</strong></td>
                <td>Runs the AI that reads enquiries and drafts replies, with contact details hidden</td>
                <td>United States</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          All three are US companies. Transfers to the US are covered by the UK International Data Transfer Addendum in
          our agreements with them. Anthropic doesn&apos;t use data sent through its API to train its models.
        </p>
        <p>
          The services you connect (such as Google, Microsoft, Meta for WhatsApp, Checkatrade or your booking system) are
          your own accounts, under your own agreements with them. We send and receive messages through them on your
          behalf.
        </p>

        <H2>How long we keep it</H2>
        <p>
          Message text is deleted after 365 days by default (180 days for health practitioners). Messages about someone&apos;s
          health or about a child are deleted after 90 days. You can shorten these in Settings.
        </p>
        <p>
          The audit trail of who did what and when is kept after the wording goes, but it never contains message text.
          When you leave HeyWorkBot, we delete your customers&apos; data within 30 days, unless you ask us to export it
          first.
        </p>

        <H2>Security, breaches and data requests</H2>
        <ul>
          <li>Everyone who signs in uses a password and a code from an authenticator app. Sign-ins time out after 30 minutes idle.</li>
          <li>Connection tokens are encrypted, and every connection is encrypted in transit.</li>
          <li>We can access your data only to set up your account, fix a problem or answer a request from you.</li>
          <li>
            If we become aware of a breach affecting your customers&apos; data, we&apos;ll tell you without undue delay and
            within 48 hours, with what we know, so you can decide whether to report it to the ICO within 72 hours.
          </li>
          <li>
            If a customer asks you to see, correct or delete their data, we&apos;ll export or erase it for you, normally
            within 5 working days. If a customer contacts us directly, we&apos;ll pass the request to you.
          </li>
          <li>
            You can ask what security we have in place, and we&apos;ll answer reasonable questions in writing. We&apos;ll
            also give you the information you need to show you&apos;re meeting your own data protection duties.
          </li>
        </ul>

        <H2>Trial, prices and ending</H2>
        <p>
          The free trial lasts 2 weeks and covers up to 20 enquiries. No card is needed, and it starts once your business
          is set up. An enquiry is one whole conversation with a customer.
        </p>
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr><th>Plan</th><th>Price a month</th><th>Enquiries included</th></tr>
            </thead>
            <tbody>
              <tr><td><strong>Starter</strong></td><td>£49</td><td>40</td></tr>
              <tr><td><strong>Busy</strong></td><td>£99</td><td>100</td></tr>
            </tbody>
          </table>
        </div>
        <p>
          Extra enquiries cost £1 each. Prices are plus VAT. You can cancel at any time, effective at the end of the month
          you&apos;ve paid for.
        </p>

        <H2 id="ai-wording">Suggested wording for your customers</H2>
        <p>
          Your customers should know an AI assistant helps with your replies. Add this to your own privacy notice, or to
          the message your customers see first:
        </p>
        <blockquote className="my-4 rounded-2xl border border-card-line bg-white px-5 py-4 text-ink">
          We use HeyWorkBot, an AI assistant, to help us reply to messages and arrange bookings. It drafts replies for us
          to check, and keeps a record of what was sent. Messages may also be used, with contact details hidden, to test
          and improve the quality of replies before changes go live. Messages are deleted after 365 days, or sooner if
          they&apos;re about health or a child.
        </blockquote>
        <p>A shorter line for an auto-reply or email signature:</p>
        <blockquote className="my-4 rounded-2xl border border-card-line bg-white px-5 py-4 text-ink">
          We use an AI assistant to help us reply to messages. We set its rules and check anything that matters.
        </blockquote>

        <H2>Questions</H2>
        <p>Email {email}. For how we handle visitors to this website, see our <a href="/privacy" className="underline">privacy notice</a>.</p>
      </main>
      <Footer />
    </>
  );
}
