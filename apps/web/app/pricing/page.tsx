import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Pricing } from "@/components/Pricing";
import { FinalCta } from "@/components/FinalCta";

// Hidden for now (owner's decision, 10 Dec 2026): not linked from the site, not in the sitemap, and not indexed.
// Shared with a business directly once its free trial is under way.
export const metadata: Metadata = {
  title: "Pricing",
  description: "HeyWorkBot plans. Try it free for 2 weeks (up to 20 enquiries).",
  alternates: { canonical: "/pricing" },
  robots: { index: false, follow: false },
};

export default function PricingPage() {
  return (
    <>
      <Header />
      <main id="main">
        <Pricing />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
