import { Hono } from "hono";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, relative, resolve, sep } from "node:path";
import { many, one, withAdmin } from "./db.js";
import { env } from "./env.js";
import { audit } from "./audit.js";
import { sign, verify } from "./crypto.js";
import { clients } from "./integrations/index.js";
import { welcomeEmail, WELCOME_DELAYS_DAYS } from "./signup-emails.js";
import { enqueue } from "./jobs/queue.js";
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
  ".jpg": "image/jpeg", ".mp4": "video/mp4",
};

/**
 * A single "bytes=start-end" range of a file of `size` bytes, for video: Safari won't play a video without it.
 * Returns undefined for no range or one we don't handle (then the whole file is sent), or "unsatisfiable".
 */
export function byteRange(header: string | undefined, size: number): { start: number; end: number } | "unsatisfiable" | undefined {
  const m = header && /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (!m[1] && !m[2])) return undefined;
  let start: number, end: number;
  if (!m[1]) { start = Math.max(0, size - Number(m[2])); end = size - 1; }      // "bytes=-500": the last 500 bytes
  else { start = Number(m[1]); end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1; }
  return start > end || start >= size ? "unsatisfiable" : { start, end };
}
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

  // The human check's site key (Cloudflare Turnstile; public by design). Kept in TURNSTILE_SITE_KEY rather than the
  // code; with none set, the forms send no check and the server doesn't ask for one unless TURNSTILE_SECRET_KEY is set.
  site.get("/human-check.json", (c) => {
    const key = process.env.TURNSTILE_SITE_KEY?.trim();
    c.header("Cache-Control", "public, max-age=300");
    return c.json(key && /^[0-9A-Za-z_-]{10,100}$/.test(key) ? { siteKey: key } : {});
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
      "default-src 'self'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://eu.i.posthog.com https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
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
    const data = await readFile(found);
    if (found.endsWith(".mp4")) {
      c.header("Accept-Ranges", "bytes");
      const r = byteRange(c.req.header("range"), data.length);
      if (r === "unsatisfiable") {
        c.header("Content-Range", `bytes */${data.length}`);
        return c.body(null, 416);
      }
      if (r) {
        c.header("Content-Range", `bytes ${r.start}-${r.end}/${data.length}`);
        return c.body(new Uint8Array(data.subarray(r.start, r.end + 1)), 206);
      }
    }
    return c.body(data);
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

export type JoinOutcome = "joined" | "invalid" | "not_human";

/**
 * Adds an email to the waitlist. Someone already on it gets the same answer as a new sign-up, so the form can't be
 * used to find out who has signed up. Only the email and the link's UTM tags are kept; the database sets the times.
 * Email addresses are never logged.
 *
 * With the human check set up (TURNSTILE_SECRET_KEY), the form's check token must pass first. With email sending set up
 * (RESEND_API_KEY), a new free-trial sign-up gets the welcome emails (sendDueWelcomes). The AI cheat sheet form shares the
 * list but isn't a free-trial sign-up, so it gets no welcome emails.
 */
export async function joinWaitlist(body: Record<string, unknown>, ip?: string): Promise<JoinOutcome> {
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !EMAIL.test(email)) return "invalid";
  if (env.humanCheckReady) {
    const token = typeof body.human === "string" ? body.human : "";
    if (!token || !(await clients.humanCheck.verify(token, ip).catch((e) => {
      console.error("waitlist: human check failed to run", String(e?.message ?? e).slice(0, 200));
      return false;
    }))) return "not_human";
  }
  const ref = typeof body.ref === "string" && /^[a-z0-9]{6,12}$/.test(body.ref) ? body.ref : null;
  const welcome = env.emailReady && body.from !== "cheat_sheet";
  const row = await withAdmin((db) => one<{ id: string }>(db,
    `insert into waitlist (email, utm_source, utm_medium, utm_campaign, ref, welcome_next_at)
     values ($1, $2, $3, $4, $5, case when $6 then now() end)
     on conflict (email) do nothing returning id`,
    [email, tag(body.utm_source), tag(body.utm_medium), tag(body.utm_campaign), ref, welcome]));
  // A sign-up from another business's link: recorded against that business (only new sign-ups count).
  if (row && ref) await recordReferral(row.id, ref, email);
  // Send the first welcome now rather than at the next sweep. If the queue is down, the sweep still gets it.
  if (row && welcome) await enqueue("welcome_emails", {}, { jobKey: "welcome_emails", maxAttempts: 1 }).catch(() => {});
  return "joined";
}

/** The link in every welcome email. No expiry: an unsubscribe link should always work. */
export const unsubscribeUrl = (waitlistId: string) => `${env.siteUrl}/waitlist/unsubscribe?t=${encodeURIComponent(sign({ k: "unsub", w: waitlistId }))}`;

/**
 * The unsubscribe page's two choices. "emails": no more emails from us (the sign-up stays, so we can still set them up).
 * "list": no more emails, and off the free-trial list altogether (the sign-up is deleted; a referral it came through
 * keeps no link to it). True if the link was genuine, even if they'd already done it.
 */
export async function unsubscribe(token: string, what: "emails" | "list" = "emails"): Promise<boolean> {
  const p = verify<{ k?: string; w?: string; exp?: number }>(token);
  if (p?.k !== "unsub" || typeof p.w !== "string" || !/^[0-9a-f-]{36}$/.test(p.w)) return false;
  await withAdmin(async (db) => {
    if (what === "list") {
      const r = await one(db, "delete from waitlist where id = $1 returning id", [p.w]);
      if (r) await audit(db, { actor: "website", action: "waitlist.removed", entity: "waitlist", entityId: p.w });
      return;
    }
    const r = await one(db, "update waitlist set unsubscribed_at = now(), welcome_next_at = null where id = $1 and unsubscribed_at is null returning id", [p.w]);
    if (r) await audit(db, { actor: "website", action: "waitlist.unsubscribed", entity: "waitlist", entityId: p.w });
  });
  return true;
}

/**
 * Sends the welcome emails that are due (run every few minutes by the worker, and straight after someone signs up).
 * Each one is claimed for 15 minutes first, so two workers never send the same email; a failed send is tried again
 * when the claim runs out. The series stops for anyone who has unsubscribed or is already on a business.
 */
export async function sendDueWelcomes(limit = 50): Promise<{ sent: number; stopped: number; failed: number }> {
  const out = { sent: 0, stopped: 0, failed: 0 };
  if (!env.emailReady) return out;
  const due = await withAdmin((db) => many<{ id: string; email: string; welcome_step: number; set_up: boolean }>(db,
    `update waitlist w set welcome_next_at = now() + interval '15 minutes'
     where w.id in (select id from waitlist where welcome_next_at <= now() and unsubscribed_at is null and welcome_step < 3
                    order by welcome_next_at limit $1 for update skip locked)
     returning w.id, w.email, w.welcome_step,
       exists (select 1 from tenant_members m where lower(m.email) = w.email) as set_up`, [limit]));
  for (const w of due) {
    if (w.set_up) {
      await withAdmin(async (db) => {
        await db.query("update waitlist set welcome_next_at = null where id = $1", [w.id]);
        await audit(db, { actor: "system", action: "waitlist.welcome_stopped", entity: "waitlist", entityId: w.id, detail: { reason: "set_up", step: w.welcome_step } });
      });
      out.stopped++;
      continue;
    }
    const step = (w.welcome_step + 1) as 1 | 2 | 3;
    const msg = welcomeEmail(step, w.email, unsubscribeUrl(w.id));
    let providerId: string | null = null;
    try {
      providerId = (await clients.email.send(msg)).id ?? null;
    } catch (e: any) {
      console.error("waitlist: welcome email failed", step, String(e?.message ?? e).slice(0, 200)); // never the address
      out.failed++;
      continue;
    }
    const nextDays = (WELCOME_DELAYS_DAYS as readonly number[])[step]; // undefined after the last one
    await withAdmin(async (db) => {
      await db.query(
        `update waitlist set welcome_step = $2,
           welcome_next_at = case when $3::int is null then null else greatest(created_at + make_interval(days => $3::int), now()) end
         where id = $1`, [w.id, step, nextDays ?? null]);
      // Keep a copy of what was sent (the unsubscribe link is in it; the page is admin-only).
      await db.query(
        `insert into waitlist_emails (waitlist_id, step, subject, body_text, body_html, provider_id) values ($1, $2, $3, $4, $5, $6)
         on conflict (waitlist_id, step) do nothing`, [w.id, step, msg.subject, msg.text, msg.html, providerId]);
      await audit(db, { actor: "system", action: "waitlist.welcome_sent", entity: "waitlist", entityId: w.id, detail: { step } });
    });
    out.sent++;
  }
  return out;
}
