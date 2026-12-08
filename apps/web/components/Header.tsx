import { Wordmark } from "./Wordmark";

// Kept deliberately simple: the page reads top to bottom, so no section links.
export function Header() {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 py-6">
      <Wordmark />
      <nav aria-label="Main" className="flex flex-wrap items-center gap-x-6 gap-y-3 text-[15px]">
        <a href="/for" className="hidden text-nav no-underline sm:inline">Who it&apos;s for</a>
        <a href="/blog" className="hidden text-nav no-underline sm:inline">Guides</a>
        <a href="/our-story" className="text-nav no-underline">Our story</a>
        <a href="/app/" className="text-nav no-underline">Sign in</a>
        <a href="/#join" className="rounded-[10px] bg-ink px-[18px] py-3 font-semibold text-white no-underline">
          Try free for 2 weeks
        </a>
      </nav>
    </header>
  );
}
