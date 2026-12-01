import { Hono } from "hono";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve, sep } from "node:path";
import { env } from "./env.js";

/**
 * The HeyWorkBot website (apps/web, built to plain files by `npm run web:build`), served at the root: heyworkbot.com/
 * and /privacy. Anything that isn't one of its files falls through to the rest of the platform (/admin, /api, webhooks).
 * Sign-ups go straight from the browser to Supabase with the public key, which can only add to the waitlist.
 */

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".txt": "text/plain; charset=utf-8", ".xml": "application/xml; charset=utf-8", ".json": "application/json",
  ".woff2": "font/woff2", ".woff": "font/woff", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon",
};
// Share images are built without an extension.
const IMAGES = new Set(["/opengraph-image", "/twitter-image"]);

export function webSite(root: string) {
  const base = resolve(root);
  const site = new Hono();

  async function file(path: string): Promise<string | undefined> {
    const full = normalize(join(base, path));
    if (full !== base && !full.startsWith(base + sep)) return undefined; // nothing outside the site's folder
    try { return (await stat(full)).isFile() ? full : undefined; } catch { return undefined; }
  }

  site.get("*", async (c, next) => {
    let path: string;
    try { path = decodeURIComponent(c.req.path); } catch { return next(); }
    if (path.startsWith("/admin") || path.startsWith("/api") || path.includes("\0")) return next();
    const candidates = path === "/" ? ["/index.html"] : extname(path) ? [path] : [path, `${path}.html`];
    let found: string | undefined;
    for (const p of candidates) if ((found = await file(p))) break;
    if (!found) return next();

    const supabase = env.supabaseUrl ? ` ${new URL(env.supabaseUrl).origin}` : "";
    // Next.js puts small inline scripts and styles in each page; the site has no user content, so they're allowed here.
    c.header("Content-Security-Policy",
      `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'${supabase}; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`);
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header("X-Frame-Options", "DENY");
    c.header("Content-Type", IMAGES.has(path) ? "image/png" : TYPES[extname(found)] ?? "application/octet-stream");
    c.header("Cache-Control", path.startsWith("/_next/static/") ? "public, max-age=31536000, immutable" : "public, max-age=300");
    return c.body(await readFile(found));
  });

  return site;
}
