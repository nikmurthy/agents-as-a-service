import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { WhatItDoes } from "@/components/WhatItDoes";
import { AuditTrail } from "@/components/AuditTrail";
import { Promises } from "@/components/Promises";
import { Pricing } from "@/components/Pricing";
import { FinalCta } from "@/components/FinalCta";
import { Footer } from "@/components/Footer";

export default function Home() {
  return (
    <>
      <Header />
      <main id="main">
        <Hero />
        <WhatItDoes />
        <AuditTrail />
        <Promises />
        <Pricing />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
