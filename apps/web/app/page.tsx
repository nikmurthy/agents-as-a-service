import { QuietFortnight } from "@/components/QuietFortnight";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { ChatDemo } from "@/components/ChatDemo";
import { MorningVideo } from "@/components/MorningVideo";
import { Team } from "@/components/Team";
import { Record } from "@/components/Record";
import { Workshop } from "@/components/Workshop";
import { WhyNow } from "@/components/WhyNow";
import { Worries } from "@/components/Worries";
import { WorksWith } from "@/components/WorksWith";
import { BuiltFor } from "@/components/BuiltFor";
import { FinalCta } from "@/components/FinalCta";
import { Footer } from "@/components/Footer";
import { JsonLd, ORG } from "@/components/JsonLd";

// What HeyWorkBot is, for search engines and AI assistants. No prices: they stay off the public site.
const product = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "HeyWorkBot",
  url: "https://heyworkbot.com/",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description: "A team of AI assistants for sole traders and small teams in the UK: drafts replies to email, website and lead site enquiries in the owner's voice, offers free times from their calendar, chases quotes and helps with reviews and marketing, with the owner approving replies and everything in one central record.",
  audience: { "@type": "BusinessAudience", name: "Sole traders and small service businesses in the UK" },
  publisher: ORG,
};

export default function Home() {
  return (
    <>
      <JsonLd data={product} />
      <QuietFortnight />
      <Header />
      <main id="main">
        <Hero />
        <Team />
        <Workshop />
        <WhyNow />
        <MorningVideo />
        <Record />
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
