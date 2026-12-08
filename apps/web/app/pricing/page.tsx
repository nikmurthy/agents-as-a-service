import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Pricing } from "@/components/Pricing";
import { FinalCta } from "@/components/FinalCta";

// Prices live on their own page (linked from the footer and the FAQ), so the home page leads with the free start.
export const metadata: Metadata = {
  title: "Pricing",
  description: "HeyWorkBot pricing: Starter £49 a month for up to 40 enquiries, Busy £99 a month for up to 100, plus VAT. Try it free for 2 weeks (up to 20 enquiries).",
  alternates: { canonical: "/pricing" },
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
