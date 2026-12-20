import { QuietFortnight } from "@/components/QuietFortnight";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { ChatDemo } from "@/components/ChatDemo";
import { MorningVideo } from "@/components/MorningVideo";
import { WhyNow } from "@/components/WhyNow";
import { Worries } from "@/components/Worries";
import { WorksWith } from "@/components/WorksWith";
import { BuiltFor } from "@/components/BuiltFor";
import { FinalCta } from "@/components/FinalCta";
import { Footer } from "@/components/Footer";
import { JsonLd, ORG } from "@/components/JsonLd";

// What HeyWorkBot is and costs, for search engines and AI assistants. Prices are set by the owner (plus VAT).
const product = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "HeyWorkBot",
  url: "https://heyworkbot.com/",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description: "An AI front office for sole traders and small teams in the UK: answers enquiries from email, WhatsApp, website forms and lead sites in the owner's voice, offers free times from their calendar, chases quotes and asks for feedback, with the owner approving replies and every step in an audit trail.",
  audience: { "@type": "BusinessAudience", name: "Sole traders and small service businesses in the UK" },
  publisher: ORG,
  offers: [
    { "@type": "Offer", name: "Starter", price: "49", priceCurrency: "GBP", description: "Up to 40 enquiries a month, plus VAT. Extra enquiries £1 each. 2-week free trial (up to 20 enquiries)." },
    { "@type": "Offer", name: "Busy", price: "99", priceCurrency: "GBP", description: "Up to 100 enquiries a month, plus VAT. Extra enquiries £1 each. 2-week free trial (up to 20 enquiries)." },
  ],
};

export default function Home() {
  return (
    <>
      <JsonLd data={product} />
      <QuietFortnight />
      <Header />
      <main id="main">
        <Hero />
        <MorningVideo />
        <WhyNow />
        <Worries />
        <ChatDemo />
        <WorksWith />
        <BuiltFor />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
