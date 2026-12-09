import { COMPANY } from "@/lib/company";

export function Footer() {
  return (
    <footer className="flex flex-wrap justify-between gap-3 pt-6 pb-10 text-[14px] text-muted">
      <span>Data hosted in London · UK GDPR · You decide what gets sent</span>
      <nav aria-label="More" className="flex flex-wrap gap-x-5 gap-y-2">
        <a href="/for" className="text-muted">Who it&apos;s for</a>
        <a href="/ai-cheat-sheet" className="text-muted">Free AI cheat sheet</a>
        <a href="/our-story" className="text-muted">Our story</a>
        <a href="/pricing" className="text-muted">Pricing</a>
        <a href="/faq" className="text-muted">Questions</a>
        <a href="/blog" className="text-muted">Guides</a>
        <a href="/privacy" className="text-muted">Privacy</a>
        <a href="/terms" className="text-muted">Terms</a>
        <a href="/llms.txt" className="text-muted">For AI assistants</a>
        <span>© 2026 heyworkbot.com · Registered in {COMPANY.registeredIn}, company no. {COMPANY.number} · {COMPANY.email}</span>
      </nav>
    </footer>
  );
}
