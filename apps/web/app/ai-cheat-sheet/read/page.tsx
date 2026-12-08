import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { CheatSheet } from "@/components/CheatSheet";

// The cheat sheet online, for people who've given their email. Kept out of search so the landing page ranks.
export const metadata: Metadata = {
  title: "How to use AI in your business: the cheat sheet",
  robots: { index: false, follow: true },
  alternates: { canonical: "/ai-cheat-sheet" },
};

export default function CheatSheetRead() {
  return (
    <>
      <div className="print:hidden"><Header /></div>
      <main id="main" className="max-w-[900px] pt-4 pb-12 print:max-w-none print:p-0">
        <CheatSheet />
        <p className="mt-6 print:hidden"><a href="/heyworkbot-ai-cheat-sheet.pdf" download>Download the PDF</a></p>
      </main>
      <div className="print:hidden"><Footer /></div>
    </>
  );
}
