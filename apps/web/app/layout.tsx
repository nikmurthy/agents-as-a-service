import type { Metadata, Viewport } from "next";
import { Inter, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { Analytics } from "@/components/Analytics";

// Fonts are downloaded at build time and served from our own site, so visitors' browsers never contact Google.
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-inter", display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap" });
// No Arial stand-in for the mono font: characters it lacks (like →) fall back to a monospace font, as in the design.

const description =
  "A small team of AI assistants for sole traders and small teams. They draft replies and help with your marketing, you approve, and it's all in one central record.";

export const metadata: Metadata = {
  metadataBase: new URL("https://heyworkbot.com"),
  title: { default: "HeyWorkBot: your AI team for the admin", template: "%s · HeyWorkBot" },
  description,
  openGraph: { type: "website", siteName: "HeyWorkBot", url: "/", locale: "en_GB", title: "You do the work you love. Your AI team does the admin.", description },
  twitter: { card: "summary_large_image", title: "You do the work you love. Your AI team does the admin.", description },
  alternates: { canonical: "/" },
};

export const viewport: Viewport = { themeColor: "#0F2A24" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${inter.variable} ${plexMono.variable}`}>
      <body className="m-0">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:rounded-[10px] focus:bg-ink focus:px-4 focus:py-3 focus:text-white">
          Skip to content
        </a>
        <div className="min-h-screen bg-paper font-sans text-ink">
          <div className="mx-auto flex max-w-[1168px] flex-col px-6">{children}</div>
        </div>
        <Analytics />
      </body>
    </html>
  );
}
