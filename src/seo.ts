import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { one, withAdmin } from "./db.js";

// SEO settings for heyworkbot.com that the team can change without a deploy. The site is built once (Next.js static
// export); as each page is served, its <title>, description and link-preview tags are swapped for any saved changes.
// The same tags are swapped in the page's Next.js data files (.txt), so moving between pages in the browser shows
// the changed titles too. Saved in platform_settings under 'seo'; pictures in site_images.

export interface SeoFields {
  title?: string;          // shown in Google and the browser tab, used exactly as written
  description?: string;    // the snippet under the title in Google
  shareTitle?: string;     // link previews (WhatsApp, LinkedIn, Facebook, X)
  shareDescription?: string;
  shareImage?: string;     // id in site_images: a 1200 × 630 JPEG
  shareImageAlt?: string;
}
export type SeoOverrides = Record<string, SeoFields>;   // by page path; "*" = link-preview defaults for every page

export interface SitePage { path: string; title: string; description: string; shareTitle: string; shareDescription: string; shareImage: string; shareImageAlt: string; hidden: boolean }

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const enc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The page a built file belongs to: out/pricing.html, out/pricing.txt and out/pricing/*.txt are all "/pricing". */
export function pageOf(file: string): string | undefined {
  const f = file.split(sep).join("/");
  if (f.startsWith("_next/") || f.startsWith("_not-found") || f === "404.html") return undefined;
  const m = f.match(/^(?:(.*)\/)?__next\.[^/]*\.txt$/);
  if (m) return "/" + (m[1] ?? "");
  const p = f.match(/^(.*)\.(html|txt)$/);
  if (!p) return undefined;
  return p[1] === "index" ? "/" : "/" + p[1].replace(/\/index$/, "");
}

const attr = (html: string, key: "name" | "property", value: string) =>
  decode(html.match(new RegExp(`<meta ${key}="${reEsc(value)}" content="([^"]*)"`))?.[1] ?? "");

/** Every page on the site with what it was built with, read from the built HTML. */
export async function sitePages(root: string): Promise<SitePage[]> {
  const out: SitePage[] = [];
  async function walk(dir: string) {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== "_next") await walk(full); continue; }
      if (!e.name.endsWith(".html")) continue;
      const path = pageOf(relative(root, full));
      if (!path) continue;
      const html = await readFile(full, "utf8");
      out.push({
        path, title: decode(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? ""),
        description: attr(html, "name", "description"), shareTitle: attr(html, "property", "og:title"),
        shareDescription: attr(html, "property", "og:description"), shareImage: attr(html, "property", "og:image"),
        shareImageAlt: attr(html, "property", "og:image:alt"), hidden: /noindex/.test(attr(html, "name", "robots")),
      });
    }
  }
  try { await walk(root); } catch { /* no built site (tests, local dev) */ }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

let cache: { at: number; value: SeoOverrides } | undefined;
export const forgetSeoCache = () => { cache = undefined; };

/** Saved changes, cached for 30 seconds so every page view doesn't hit the database. */
export async function seoOverrides(): Promise<SeoOverrides> {
  if (cache && Date.now() - cache.at < 30_000) return cache.value;
  let value: SeoOverrides = {};
  try {
    value = (await withAdmin((db) => one<{ value: SeoOverrides }>(db, "select value from platform_settings where key = 'seo'")))?.value ?? {};
  } catch { /* the site still works without the database */ }
  cache = { at: Date.now(), value };
  return value;
}

/** What actually applies to a page: its own changes, then the site-wide link-preview defaults. */
export function effective(o: SeoOverrides, path: string): SeoFields {
  const page = o[path] ?? {}, all = o["*"] ?? {};
  return {
    title: page.title, description: page.description,
    shareTitle: page.shareTitle ?? all.shareTitle, shareDescription: page.shareDescription ?? all.shareDescription,
    shareImage: page.shareImage ?? all.shareImage, shareImageAlt: page.shareImage ? page.shareImageAlt : page.shareImageAlt ?? all.shareImageAlt,
  };
}

export const imageUrl = (id: string) => `https://heyworkbot.com/site-images/${id}.jpg`;

/** The tags to change: [kind, key, value]. kind "title" is the <title> element. */
function changes(f: SeoFields): [string, string, string][] {
  const c: [string, string, string][] = [];
  if (f.title) c.push(["title", "", f.title]);
  if (f.description) c.push(["name", "description", f.description]);
  if (f.shareTitle) c.push(["property", "og:title", f.shareTitle], ["name", "twitter:title", f.shareTitle]);
  if (f.shareDescription) c.push(["property", "og:description", f.shareDescription], ["name", "twitter:description", f.shareDescription]);
  if (f.shareImage) {
    c.push(["property", "og:image", imageUrl(f.shareImage)], ["name", "twitter:image", imageUrl(f.shareImage)],
      ["property", "og:image:type", "image/jpeg"], ["name", "twitter:image:type", "image/jpeg"],
      ["property", "og:image:width", "1200"], ["property", "og:image:height", "630"], ["name", "twitter:image:width", "1200"], ["name", "twitter:image:height", "630"]);
  }
  if (f.shareImageAlt) c.push(["property", "og:image:alt", f.shareImageAlt], ["name", "twitter:image:alt", f.shareImageAlt]);
  return c;
}

/**
 * Applies a page's changes to a built file. Handles the HTML tags, the Next.js data (JSON in .txt files) and the
 * same data inlined in the HTML as a JavaScript string (quotes escaped as \").
 */
export function applySeo(content: string, kind: "html" | "txt", f: SeoFields): string {
  let s = content;
  const json = (v: string) => JSON.stringify(v).slice(1, -1);          // the value inside "..." in JSON
  const json2 = (v: string) => json(JSON.stringify(v).slice(1, -1));   // the same, inside a JS string
  for (const [k, key, value] of changes(f)) {
    if (kind === "html") {
      s = k === "title"
        ? s.replace(/<title>[^<]*<\/title>/, () => `<title>${enc(value)}</title>`)
        : s.replace(new RegExp(`(<meta ${k}="${reEsc(key)}" content=")[^"]*(")`, "g"), (_m, a, b) => `${a}${enc(value)}${b}`);
      // Inline data: \"name\":\"description\",\"content\":\"...\"  or  [\"$\",\"title\",\"0\",{\"children\":\"...\"}]
      const head = k === "title" ? `\\\\"title\\\\",\\\\"0\\\\",\\{\\\\"children\\\\":\\\\"` : `\\\\"${k}\\\\":\\\\"${reEsc(key)}\\\\",\\\\"content\\\\":\\\\"`;
      s = s.replace(new RegExp(`(${head})((?:(?!\\\\").)*)(\\\\")`, "g"), (_m, a, _v, b) => `${a}${json2(value)}${b}`);
    } else {
      const head = k === "title" ? `"title","0",\\{"children":"` : `"${k}":"${reEsc(key)}","content":"`;
      s = s.replace(new RegExp(`(${head})((?:[^"\\\\]|\\\\.)*)(")`, "g"), (_m, a, _v, b) => `${a}${json(value)}${b}`);
    }
  }
  return s;
}
