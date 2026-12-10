import { Hono } from "hono";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, relative, resolve, sep } from "node:path";
import { one, withAdmin } from "./db.js";
import { recordReferral } from "./referrals.js";
import { applySeo, effective, pageOf, seoOverrides } from "./seo.js";

/**
 * The HeyWorkBot website (apps/web, built to plain files by `npm run web:build`), served at the root: heyworkbot.com/
 * and /privacy. Anything that isn't one of its files falls through to the rest of the platform (/admin, /api, webhooks).
 * Sign-ups are posted to /waitlist on this server (joinWaitlist), never to Supabase's web API.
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

  // The website's PostHog project key (public by design: it can only send visit counts). Kept in the POSTHOG_KEY
  // setting rather than the code; with none set, the site runs without analytics.
  site.get("/analytics.json", (c) => {
    const key = process.env.POSTHOG_KEY?.trim();
    c.header("Cache-Control", "public, max-age=300");
    return c.json(key && /^phc_[A-Za-z0-9]+$/.test(key) ? { posthogKey: key } : {});
  });

  // Link-preview pictures uploaded on the Website SEO page.
  site.get("/site-images/:file{[0-9a-f-]{36}\\.jpg}", async (c) => {
    const id = c.req.param("file").slice(0, 36);
    const img = await withAdmin((db) => one<{ data: Buffer }>(db, "select data from site_images where id = $1", [id])).catch(() => undefined);
    if (!img) return c.notFound();
    c.header("Content-Type", "image/jpeg");
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Cache-Control", "public, max-age=31536000, immutable");   // a new picture gets a new id
    return c.body(new Uint8Array(img.data));
  });

  site.get("*", async (c, next) => {
    let path: string;
    try { path = decodeURIComponent(c.req.path); } catch { return next(); }
    if (path.startsWith("/admin") || path === "/app" || path.startsWith("/app/") || path.startsWith("/api") || path.includes("\0")) return next();
    const candidates = path === "/" ? ["/index.html"] : extname(path) ? [path] : [path, `${path}.html`];
    let found: string | undefined;
    for (const p of candidates) if ((found = await file(p))) break;
    if (!found) return next();

    // Next.js puts small inline scripts and styles in each page; the site has no user content, so they're allowed here.
    c.header("Content-Security-Policy",
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://eu.i.posthog.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header("X-Frame-Options", "DENY");
    c.header("Content-Type", IMAGES.has(path) ? "image/png" : TYPES[extname(found)] ?? "application/octet-stream");
    const kind = found.endsWith(".html") ? "html" : found.endsWith(".txt") ? "txt" : undefined;
    // Pages and their data change when the team edits SEO settings, so browsers only keep them for a minute.
    c.header("Cache-Control", path.startsWith("/_next/static/") ? "public, max-age=31536000, immutable" : kind ? "public, max-age=60" : "public, max-age=300");
    const page = kind && pageOf(relative(base, found));
    if (page) {
      const f = effective(await seoOverrides(), page);
      if (Object.values(f).some(Boolean)) return c.body(applySeo(await readFile(found, "utf8"), kind!, f));
    }
    return c.body(await readFile(found));
  });

  return site;
}

// ---------------------------------------------------------------- Waitlist sign-ups

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const tag = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 100) : null);

/** A few sign-ups a minute from one address is plenty for a person; more is a script. Per server process. */
const recent = new Map<string, number[]>();
export function tooMany(ip: string, now = Date.now(), limit = 5, windowMs = 60_000): boolean {
  const times = (recent.get(ip) ?? []).filter((t) => now - t < windowMs);
  times.push(now);
  recent.set(ip, times);
  if (recent.size > 10_000) recent.clear(); // never grows without bound
  return times.length > limit;
}

export type JoinOutcome = "joined" | "invalid";

/**
 * Adds an email to the waitlist. Someone already on it gets the same answer as a new sign-up, so the form can't be
 * used to find out who has signed up. Only the email and the link's UTM tags are kept; the database sets the times.
 * Email addresses are never logged.
 */
export async function joinWaitlist(body: Record<string, unknown>): Promise<JoinOutcome> {
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !EMAIL.test(email)) return "invalid";
  const ref = typeof body.ref === "string" && /^[a-z0-9]{6,12}$/.test(body.ref) ? body.ref : null;
  const row = await withAdmin((db) => one<{ id: string }>(db,
    `insert into waitlist (email, utm_source, utm_medium, utm_campaign, ref) values ($1, $2, $3, $4, $5) on conflict (email) do nothing returning id`,
    [email, tag(body.utm_source), tag(body.utm_medium), tag(body.utm_campaign), ref]));
  // A sign-up from another business's link: recorded against that business (only new sign-ups count).
  if (row && ref) await recordReferral(row.id, ref, email);
  return "joined";
}
