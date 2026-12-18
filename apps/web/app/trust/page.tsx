import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { FinalCta } from "@/components/FinalCta";
import { H2, proseClass } from "@/components/Prose";
import { HardestEnquiry, MissedEnquiryCalculator } from "@/components/TrustTools";

// For sole traders and small teams who don't know us yet: the risks they worry about, answered plainly.
// Only say what the product does and what the FAQ and privacy pages already say. No prices, no provider names,
// no testimonials, and examples are labelled as examples.
export const metadata: Metadata = {
  title: "How HeyWorkBot keeps you in control",
  description: "Nothing goes to a customer without your OK. How awkward enquiries are handled, what is written down, and how your data is looked after.",
  alternates: { canonical: "/trust" },
};

const Card = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="rounded-[16px] border border-card-line bg-white p-5">
    <h3 className="m-0 mb-1 text-[18px] leading-snug text-ink">{title}</h3>
    <p className="m-0 text-[16px] leading-snug">{children}</p>
  </div>
);

const LOG: [string, string][] = [
  ["09:12", "An enquiry arrives by email: a customer asks for a quote for an oak-look floor in a kitchen, about 4 by 3 metres."],
  ["09:12", "WorkBot reads it, takes out the contact details, and works out it's a new quote request it can help with."],
  ["09:12", "It writes a reply using your price guide, your opening hours and your sign-off, and checks the tone and clarity."],
  ["09:14", "You read the draft, change one word and approve it."],
  ["09:14", "The reply is sent from your email. The log keeps who wrote what and why."],
];

export default function TrustPage() {
  return (
    <>
      <Header />
      <main id="main" className={`max-w-[820px] pt-6 pb-16 ${proseClass}`}>
        <span className="text-[13px] font-semibold uppercase tracking-[0.08em] text-green">For sole traders and small teams</span>
        <h1 className="mt-3 mb-0 text-[40px] font-bold leading-[1.1] tracking-[-0.03em] text-ink">You stay in control of every reply.</h1>
        <p className="text-[19px]">
          It&apos;s fair to be wary of handing your customers to something you&apos;ve only just heard of. So here is exactly
          how HeyWorkBot keeps you in charge, and where it hands things back to you.
        </p>

        <H2>Nothing goes out without your OK</H2>
        <div className="my-5 grid gap-3 sm:grid-cols-3">
          <Card title="You approve every reply">Each reply waits for you. If you later choose to let one kind go automatically, it still comes to you now and then as a spot check, and you&apos;re told each time.</Card>
          <Card title="The tricky ones come to you">Complaints, anything it can&apos;t price, anything about health, and anything it isn&apos;t sure about are held for you, with the reason.</Card>
          <Card title="Everything is written down">Every enquiry, draft and send is in a plain-English log: what was said, who wrote it and why.</Card>
        </div>

        <H2>If it gets something wrong</H2>
        <p>
          Because you approve each reply, nothing reaches a customer that you haven&apos;t seen. If you&apos;ve chosen to let a
          kind of reply go automatically, you can turn that off, or pause HeyWorkBot altogether, whenever you like. And
          because everything is in the log, you can always see what it did and why, instead of taking our word for it.
        </p>

        <H2>Try to break it</H2>
        <p>The enquiries that worry people most are the awkward ones. Pick one to see what HeyWorkBot does with it.</p>
        <HardestEnquiry />

        <H2>What gets written down</H2>
        <p>Here&apos;s one enquiry from start to finish, as it appears in your log.</p>
        <div className="rounded-[16px] border border-card-line bg-white p-5 sm:p-6">
          <p className="m-0 mb-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-muted"><span className="font-mono">Example</span> · a made-up enquiry</p>
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {LOG.map(([t, text]) => (
              <li key={t + text} className="flex gap-4 text-[16px] leading-snug">
                <span className="font-mono text-[14px] text-green">{t}</span><span>{text}</span>
              </li>
            ))}
          </ol>
        </div>

        <H2>How your data is looked after</H2>
        <ul>
          <li><strong>Stored in London.</strong> Messages, contacts and the log are kept in London.</li>
          <li><strong>Contact details are taken out first.</strong> Before the AI reads a message, email addresses, phone numbers and street addresses are removed. It sees only the postcode area and the customer&apos;s first name.</li>
          <li><strong>Card, bank, NHS and National Insurance numbers are never kept.</strong> They&apos;re masked before a message is saved.</li>
          <li><strong>Your data stays yours alone.</strong> Each business&apos;s data is kept separate from every other business&apos;s, and connection passwords and tokens are stored encrypted.</li>
          <li><strong>Deleted when you say.</strong> Message text is deleted after a period you choose, and sooner for anything about health or a child. You can export or erase everything held about one person.</li>
          <li><strong>Not used to train AI.</strong> To write replies, the message text (without contact details) is sent to our AI provider, which may process it in the United States under UK GDPR safeguards. It doesn&apos;t use it to train its models.</li>
        </ul>
        <p>More in the <a href="/faq">questions and answers</a> and the <a href="/privacy">privacy notice</a>.</p>

        <H2>What a missed enquiry costs you</H2>
        <p>Not a sales pitch, just a sum you can do with your own figures.</p>
        <MissedEnquiryCalculator />

        <H2>We set it up with you</H2>
        <p>
          There&apos;s a short set-up call. We connect where your enquiries arrive and show WorkBot how you like to
          reply. Your 2 weeks free start once you&apos;re set up, for up to 20 enquiries, and no card is needed.
        </p>
      </main>
      <FinalCta />
      <Footer />
    </>
  );
}
