// Accessibility scan for the public site (apps/web).
//
// Opens every page listed in the sitemap (plus a few unlinked ones) at phone
// width in Chromium, runs axe-core with the WCAG 2.1 A and AA rules, and saves
// a full-page screenshot of each page.
//
// Usage: node scripts/a11y-scan.mjs [baseUrl]   (default http://localhost:3000)
// Needs the site running (npm run build && npm start in apps/web) and
// Playwright with Chromium installed. Run from apps/web so dependencies resolve:
//   cd apps/web && node ../../scripts/a11y-scan.mjs
//
// Failures: a problem is "known" if its key (rule | route | selector) is in
// KNOWN_ISSUES below. The scan fails only on problems that are not known. Fix a
// known problem, then delete its line. Set A11Y_PRINT_KNOWN=1 to print the
// current keys, ready to paste in.

import { createRequire } from "node:module";
import { join } from "node:path";
import { mkdir, writeFile, appendFile } from "node:fs/promises";

// Load the dev dependencies from the folder the script is run in (apps/web).
const require = createRequire(join(process.cwd(), "package.json"));
const { chromium } = require("playwright");
const { AxeBuilder } = require("@axe-core/playwright");

const BASE = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const OUT = process.env.A11Y_OUT || "a11y-screenshots";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

// Pages that exist but are not in the sitemap.
const EXTRA_ROUTES = ["/pricing", "/try", "/ai-cheat-sheet/read"];

// Problems already on the site when this check was added. Each needs its own
// backlog item. Format: "rule | route | selector".
const KNOWN_ISSUES = new Set([
  "link-in-text-block | / | a[href$=\"faq#your-data\"]",
  "link-in-text-block | /faq | .mt-10 > a[href$=\"blog\"]",
  "link-in-text-block | /blog/missed-calls-cost-tradespeople | .text-\\[15px\\].mt-6.text-body > a[href$=\"faq\"]",
  "link-in-text-block | /blog/reply-to-checkatrade-leads-fast | .text-\\[15px\\].mt-6.text-body > a[href$=\"faq\"]",
  "link-in-text-block | /blog/winter-emergency-enquiries-plumbers | .text-\\[15px\\].mt-6.text-body > a[href$=\"faq\"]",
  "link-in-text-block | /blog/ai-assistant-tradespeople-your-voice | .text-\\[15px\\].mt-6.text-body > a[href$=\"faq\"]",
  "link-in-text-block | /blog/reduce-salon-no-shows | .text-\\[15px\\].mt-6.text-body > a[href$=\"faq\"]",
  "link-in-text-block | /blog/one-chair-salon-no-receptionist | .text-\\[15px\\].mt-6.text-body > a[href$=\"faq\"]",
  "link-in-text-block | /blog/sole-trader-evening-admin | .text-\\[15px\\].mt-6.text-body > a[href$=\"faq\"]",
  "link-in-text-block | /blog/ai-for-tradespeople-uk | .mt-6 > a[href$=\"faq\"]",
  "link-in-text-block | /blog/ai-for-physios-and-therapists | .mt-6 > a[href$=\"faq\"]",
  "link-in-text-block | /blog/ai-for-salons-and-beauty | .mt-6 > a[href$=\"faq\"]",
  "link-in-text-block | /blog/ai-for-accountants-and-consultants | .mt-6 > a[href$=\"faq\"]",
  "link-in-text-block | /blog/answer-customer-enquiries-while-on-a-job | .mt-6 > a[href$=\"faq\"]",
  "link-in-text-block | /blog/ai-receptionist-vs-chatbot-vs-virtual-assistant | .text-\\[15px\\].mt-6.text-body > a[href$=\"faq\"]",
  "link-in-text-block | /blog/whatsapp-business-24-hour-rule | .mt-6 > a[href$=\"faq\"]",
  "link-in-text-block | /blog/follow-up-quotes-without-being-pushy | .mt-6 > a[href$=\"faq\"]",
  "link-in-text-block | /blog/uk-gdpr-ai-small-business-checklist | .mt-6 > a[href$=\"faq\"]",
  "link-in-text-block | /pricing | .text-green[href$=\"/#join\"]",
  "link-in-text-block | /pricing | .text-green[href$=\"faq\"]",
  "color-contrast | /ai-cheat-sheet/read | .border.border-card-line.bg-white:nth-child(2) > .text-\\[15px\\]",
]);

async function routesFromSitemap() {
  const res = await fetch(`${BASE}/sitemap.xml`);
  if (!res.ok) throw new Error(`sitemap.xml returned ${res.status}`);
  const xml = await res.text();
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  return [...new Set([...paths, ...EXTRA_ROUTES])];
}

const slug = (route) => (route === "/" ? "home" : route.replace(/^\//, "").replace(/\//g, "-"));

const routes = await routesFromSitemap();
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch(process.env.A11Y_CHROMIUM ? { executablePath: process.env.A11Y_CHROMIUM } : {});
const context = await browser.newContext({ viewport: { width: 375, height: 800 }, deviceScaleFactor: 1 });
const found = []; // { key, rule, route, selector, help }

for (const route of routes) {
  const page = await context.newPage();
  const res = await page.goto(BASE + route, { waitUntil: "networkidle" });
  if (!res || res.status() >= 400) {
    found.push({ key: `page-status-${res ? res.status() : "none"} | ${route} | -`, rule: "page-status", route, selector: "-", help: `page returned ${res ? res.status() : "no response"}` });
    await page.close();
    continue;
  }
  await page.screenshot({ path: `${OUT}/${slug(route)}.png`, fullPage: true });
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  for (const v of results.violations) {
    for (const node of v.nodes) {
      const selector = node.target.join(" ");
      found.push({ key: `${v.id} | ${route} | ${selector}`, rule: v.id, route, selector, help: v.help });
    }
  }
  await page.close();
}
await browser.close();

if (process.env.A11Y_PRINT_KNOWN) {
  for (const f of found) console.log(`  ${JSON.stringify(f.key)},`);
}

const fresh = found.filter((f) => !KNOWN_ISSUES.has(f.key));
const known = found.length - fresh.length;
const lines = [
  `## Accessibility scan (375px, WCAG 2.1 A and AA)`,
  ``,
  `Scanned ${routes.length} pages. ${fresh.length} new problem(s), ${known} known.`,
  ``,
  ...fresh.map((f) => `- **${f.rule}** on \`${f.route}\` at \`${f.selector}\`: ${f.help}`),
];
const summary = lines.join("\n");
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
else await writeFile(`${OUT}/summary.md`, summary + "\n");

process.exit(fresh.length ? 1 : 0);
