import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { TryIt } from "@/components/TryIt";

// A hands-on demo for the cheat sheet and the talks. Kept out of search and the sitemap so it only gets visitors we send.
export const metadata: Metadata = {
  title: "Try it on a reply you've already sent",
  description: "Paste an enquiry you've already answered and see the reply HeyWorkBot would draft. No sign-up.",
  robots: { index: false, follow: true },
  alternates: { canonical: "/try" },
};

export default function Try() {
  return (
    <>
      <Header />
      <main id="main" className="pb-16">
        <section className="flex flex-col gap-5 pt-6 pb-8 md:pt-10">
          <span className="text-[13px] font-semibold uppercase tracking-[0.08em] text-green">Try it now, no sign-up</span>
          <h1 className="m-0 max-w-[820px] text-[38px] font-bold leading-[1.06] tracking-[-0.03em] md:text-[52px]">Try it on a reply you&apos;ve already sent.</h1>
          <p className="m-0 max-w-[640px] text-[19px] leading-normal text-body">
            Paste an enquiry you answered this week and see the reply HeyWorkBot would have drafted. Then compare it with what you actually sent.
          </p>
        </section>
        <TryIt />
      </main>
      <Footer />
    </>
  );
}
