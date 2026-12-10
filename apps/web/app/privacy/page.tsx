import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: "What heyworkbot.com collects, why, who handles it and how long we keep it.",
  alternates: { canonical: "/privacy" },
};

/**
 * Privacy notice for heyworkbot.com and the free-trial list (UK GDPR, PECR), written from what the site actually does.
 * If the site changes (a new tool, new emails, the product launches), update this page in the same change.
 * The owner chose (10 Dec 2026) not to name service providers or show the registered office address: the notice
 * describes each provider and invites people to ask for details.
 * TODO (owner): add the ICO registration number to "Who we are" once registered; check that each provider's agreement
 * includes the UK International Data Transfer Addendum (or the provider is certified under the UK Extension to the DPF).
 */

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-10 mb-3 text-[24px] tracking-[-0.02em] text-ink">{children}</h2>;
}

const CONTACT = "hello@heyworkbot.com";

export default function Privacy() {
  return (
    <>
      <Header />
      <main id="main" className="max-w-[720px] pt-6 pb-16 text-[17px] leading-[1.6] text-body [&_p]:my-4 [&_ul]:my-4 [&_ul]:list-disc [&_ul]:pl-6 [&_li]:mb-2 [&_strong]:text-ink">
        <h1 className="m-0 text-[40px] font-bold leading-[1.1] tracking-[-0.03em] text-ink">Privacy notice</h1>
        <p className="mt-3 text-muted">heyworkbot.com and the HeyWorkBot free trial · Last updated 10 December 2026</p>

        <p>
          This notice explains what happens to your information when you visit heyworkbot.com or sign up for the free
          trial. We collect very little, so it&apos;s short.
        </p>
        <p>
          It covers this website only. When HeyWorkBot opens to businesses, we&apos;ll publish a separate notice for the
          businesses that use it and for their customers.
        </p>

        <H2>The short version</H2>
        <ul>
          <li>If you sign up, we keep your email address and use it only to set you up and to email you about HeyWorkBot.</li>
          <li>We count visits to the site, without cookies and without knowing who you are.</li>
          <li>Sign-ups are stored in London. Visit counts are stored in Frankfurt, and records of the emails we send are kept in the US for 30 days.</li>
          <li>We never sell your information, and you can ask us to delete it at any time.</li>
        </ul>

        <H2>Who we are</H2>
        <p>
          HeyWorkBot is run by <strong>Health &amp; Technology Advisory Limited</strong>, a company registered in England
          and Wales (company number 17347699). We&apos;re the &ldquo;controller&rdquo; of your information: we decide how
          it&apos;s used, and we&apos;re responsible for it.
        </p>
        <p>For anything about your information, email <strong>{CONTACT}</strong>.</p>

        <H2>What we collect, why, and our legal reason</H2>
        <div className="overflow-x-auto">
          <table className="my-4 w-full border-collapse text-[16px] [&_td]:align-top [&_th]:pb-2 [&_th]:pr-4 [&_th]:text-left [&_th]:text-[15px] [&_th]:text-ink max-sm:[&_thead]:hidden max-sm:[&_tr]:block max-sm:[&_tr]:border-t max-sm:[&_tr]:border-rule max-sm:[&_tr]:py-3 max-sm:[&_td]:block max-sm:[&_td]:py-1 sm:[&_td]:border-t sm:[&_td]:border-rule sm:[&_td]:py-3 sm:[&_td]:pr-4 max-sm:[&_td[data-label]]:before:font-semibold max-sm:[&_td[data-label]]:before:text-ink max-sm:[&_td[data-label]]:before:content-[attr(data-label)_'_']">
            <thead>
              <tr><th>What</th><th>Why</th><th>Legal reason</th></tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Your email address</strong>, if you sign up for the free trial or the AI cheat sheet</td>
                <td data-label="Why:">To get in touch and set you up for your free trial. If you signed up for the free trial, we also send three welcome emails over your first week, and the occasional update after that.</td>
                <td data-label="Legal reason:">Your consent, given when you join (UK GDPR Article 6(1)(a), and PECR for emails).</td>
              </tr>
              <tr>
                <td><strong>When you signed up</strong></td>
                <td data-label="Why:">A record that you asked to hear from us.</td>
                <td data-label="Legal reason:">Our legal duty to be able to show consent (Article 6(1)(c)).</td>
              </tr>
              <tr>
                <td><strong>Which link brought you here</strong>, if it had a campaign tag (for example &ldquo;instagram&rdquo;)</td>
                <td data-label="Why:">To see which of our posts work. It doesn&apos;t identify you.</td>
                <td data-label="Legal reason:">Our legitimate interest in knowing what works (Article 6(1)(f)).</td>
              </tr>
              <tr>
                <td><strong>Which business referred you</strong>, if you followed another business owner&apos;s link</td>
                <td data-label="Why:">So they can get their extra free enquiries when you start paying. They only see a count, never your email or name.</td>
                <td data-label="Legal reason:">Our legitimate interest in running the referral scheme (Article 6(1)(f)).</td>
              </tr>
              <tr>
                <td><strong>Visit counts</strong>: pages viewed, buttons clicked, whether you joined, the website you came from, and your browser, device type and rough location (country or city) worked out from your IP address</td>
                <td data-label="Why:">To understand how many people visit and what they find useful. We never link this to your email address.</td>
                <td data-label="Legal reason:">Our legitimate interest in improving the site (Article 6(1)(f)).</td>
              </tr>
              <tr>
                <td><strong>Your IP address</strong>, for one minute</td>
                <td data-label="Why:">To stop automated programs filling the list with fake sign-ups.</td>
                <td data-label="Legal reason:">Our legitimate interest in keeping the site secure (Article 6(1)(f)).</td>
              </tr>
              <tr>
                <td><strong>A check that you&apos;re a person</strong>, when you use a sign-up form: technical details of your browser and device, and your IP address</td>
                <td data-label="Why:">To tell people apart from automated programs. Most people never see it; a few are asked to tick a box. It isn&apos;t used to track you.</td>
                <td data-label="Legal reason:">Our legitimate interest in keeping the site secure (Article 6(1)(f)).</td>
              </tr>
              <tr>
                <td><strong>Records of the emails we send you</strong>: when each was sent and whether it was delivered</td>
                <td data-label="Why:">To make sure our emails arrive, and to stop sending if you unsubscribe or an address doesn&apos;t work.</td>
                <td data-label="Legal reason:">Our legitimate interest in sending emails reliably (Article 6(1)(f)).</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          We don&apos;t ask for your name. We don&apos;t buy mailing lists, use your information for advertising, or make
          decisions about you automatically.
        </p>
        <p>
          You can withdraw your consent at any time: use the unsubscribe link in any email from us, or email{" "}
          <strong>{CONTACT}</strong>. We&apos;ll stop straight away. The unsubscribe page also lets you come off the
          free-trial list altogether, which deletes your sign-up. You can also object to anything we do on the basis of
          legitimate interests, and we&apos;ll stop unless we have a strong reason to carry on.
        </p>

        <H2>Cookies and your device</H2>
        <p>
          This site doesn&apos;t use cookies for tracking or advertising. Our check that you&apos;re a person may store
          what it needs to work on your device, only while you use a sign-up form. The site itself keeps one thing on your
          device: the campaign tag or referral code from
          the link you followed, so we know which link brought you if you sign up. It&apos;s kept only while the tab is open and is
          deleted when you close it.
        </p>
        <p>
          If your browser sends a &ldquo;Do Not Track&rdquo; signal, we don&apos;t count your visit at all. Our visit
          counter also ignores obvious automated programs.
        </p>

        <H2>Who else handles it</H2>
        <p>We use a few companies to run the site. They act only on our instructions and can&apos;t use your information for themselves.</p>
        <ul>
          <li><strong>A database provider</strong> stores sign-ups, in its London data centre.</li>
          <li><strong>A hosting provider</strong> runs this website, in its London data centre.</li>
          <li><strong>A visit-counting service</strong> counts visits, in its EU data centre in Frankfurt, Germany. It never receives your email address and doesn&apos;t record your screen.</li>
          <li><strong>An email service</strong> sends our emails. It receives your email address and the email itself, and keeps a record of each email for 30 days, in the US.</li>
          <li><strong>A bot-check service</strong> checks that sign-ups come from people. It never receives your email address.</li>
        </ul>
        <p>For more details about the companies we use, please contact us at <strong>{CONTACT}</strong>.</p>
        <p>
          The EU is recognised in UK law as protecting personal data to UK standards. Most of these companies are based in
          the US. Where your information is stored in the US, or their staff need to access it from there, it&apos;s covered
          by the UK&apos;s approved safeguards in our agreements with them.
        </p>
        <p>
          We&apos;d only share your information with anyone else if the law required it, for example a court order.
        </p>

        <H2>How long we keep it</H2>
        <ul>
          <li>
            <strong>Your email address:</strong> until you take yourself off the list or ask us to delete it. If you
            haven&apos;t started using HeyWorkBot within 12 months of signing up, we delete it then. If you only unsubscribe
            from emails, we keep your sign-up so we can still set you up if you get in touch.
          </li>
          <li><strong>Visit counts:</strong> up to 12 months, then deleted.</li>
          <li><strong>Records of the emails we send:</strong> 30 days.</li>
          <li><strong>Your IP address for stopping fake sign-ups:</strong> one minute.</li>
        </ul>

        <H2>Keeping it safe</H2>
        <p>
          The list of sign-ups can only be read by us. It isn&apos;t reachable from the website, and every connection is
          encrypted.
        </p>

        <H2>Your rights</H2>
        <p>Under UK data protection law, you can ask us to:</p>
        <ul>
          <li>tell you what we hold about you and give you a copy;</li>
          <li>correct it;</li>
          <li>delete it;</li>
          <li>stop or limit what we do with it, or object to it; and</li>
          <li>give it to you in a format you can take elsewhere.</li>
        </ul>
        <p>
          Email <strong>{CONTACT}</strong>. It&apos;s free, and we&apos;ll reply within one month. We may ask you to confirm
          the request from the email address you signed up with, so we know it&apos;s you.
        </p>
        <p>
          If you&apos;re unhappy with how we&apos;ve handled your information, please tell us first so we can put it right.
          You can also complain to the Information Commissioner&apos;s Office at{" "}
          <a href="https://ico.org.uk/make-a-complaint/" className="underline">ico.org.uk/make-a-complaint</a> or on 0303
          123 1113.
        </p>

        <H2>Children</H2>
        <p>HeyWorkBot is for businesses. Signing up isn&apos;t meant for anyone under 18, and we&apos;ll delete a sign-up we learn is from a child.</p>

        <H2>Changes</H2>
        <p>
          If we change this notice, we&apos;ll update the date at the top. If a change affects how we use your email
          address, we&apos;ll email you before it takes effect.
        </p>
      </main>
      <Footer />
    </>
  );
}
