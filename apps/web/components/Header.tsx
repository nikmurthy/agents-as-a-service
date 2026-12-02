import { Wordmark } from "./Wordmark";

// Links start with "/" so they also work from the privacy page.
const links = [
  { href: "/#what", label: "What it does" },
  { href: "/#audit", label: "Audit trail" },
  { href: "/#pricing", label: "Pricing" },
];

export function Header() {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 py-6">
      <Wordmark />
      <nav aria-label="Main" className="flex flex-wrap items-center gap-x-6 gap-y-3 text-[15px]">
        {links.map((l) => (
          <a key={l.href} href={l.href} className="text-nav no-underline">{l.label}</a>
        ))}
        <a href="/app/" className="text-nav no-underline">Sign in</a>
        <a href="/#join" className="rounded-[10px] bg-ink px-[18px] py-3 font-semibold text-white no-underline">
          Join the waitlist
        </a>
      </nav>
    </header>
  );
}
