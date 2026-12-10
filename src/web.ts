import { Hono } from "hono";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, relative, resolve, sep } from "node:path";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { many, one, withAdmin } from "./db.js";
import { env } from "./env.js";
import { audit } from "./audit.js";
import { sign, verify } from "./crypto.js";
import { clients } from "./integrations/index.js";
import { codeEmail, welcomeEmail, WELCOME_DELAYS_DAYS } from "./signup-emails.js";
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

export type JoinOutcome = "joined" | "check_email" | "invalid" | "error";

const CODE_MINUTES = 15;
const CODE_TRIES = 5;
const RESEND_AFTER_SECONDS = 30;
const CODES_PER_DAY = 5;

/** A keyed hash of the code: the code itself is never stored. */
const codeHash = (email: string, code: string) => createHmac("sha256", env.signingSecret).update(`waitlist:${email}:${code}`).digest("base64url");
const cleanEmail = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");
const validEmail = (e: string) => !!e && e.length <= 254 && EMAIL.test(e);

/**
 * Adds an email to the waitlist. Someone already on it gets the same answer as a new sign-up, so the form can't be
 * used to find out who has signed up. Only the email and the link's UTM tags are kept; the database sets the times.
 * Email addresses are never logged.
 *
 * With email sending set up (RESEND_API_KEY), every sign-up is sent a 6-digit code and only counts once it's typed in
 * (verifyWaitlist): the answer is then "check_email". Without it, sign-ups are saved straight away, as before.
 * Asking again sends a new code, at most one every 30 seconds and 5 a day per address; past that the answer is the same
 * but nothing is sent, so the form can't be used to flood someone's inbox.
 */
export async function joinWaitlist(body: Record<string, unknown>): Promise<JoinOutcome> {
  const email = cleanEmail(body.email);
  if (!validEmail(email)) return "invalid";
  const ref = typeof body.ref === "string" && /^[a-z0-9]{6,12}$/.test(body.ref) ? body.ref : null;
  // The AI cheat sheet form shares the list but isn't a free-trial sign-up: no code and no welcome emails.
  const checking = env.emailReady && body.from !== "cheat_sheet";
  const row = await withAdmin((db) => one<{ id: string }>(db,
    `insert into waitlist (email, utm_source, utm_medium, utm_campaign, ref, verify_required) values ($1, $2, $3, $4, $5, $6)
     on conflict (email) do nothing returning id`,
    [email, tag(body.utm_source), tag(body.utm_medium), tag(body.utm_campaign), ref, checking]));
  if (!checking) {
    // A sign-up from another business's link: recorded against that business (only new sign-ups count).
    if (row && ref) await recordReferral(row.id, ref, email);
    return "joined";
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const sent = await withAdmin((db) => one<{ id: string }>(db,
    `update waitlist set code_hash = $2, code_expires_at = now() + make_interval(mins => $3), code_attempts = 0, code_sent_at = now(),
       codes_sent = case when codes_window_at is null or codes_window_at < now() - interval '24 hours' then 1 else codes_sent + 1 end,
       codes_window_at = case when codes_window_at is null or codes_window_at < now() - interval '24 hours' then now() else codes_window_at end
     where email = $1
       and (code_sent_at is null or code_sent_at < now() - make_interval(secs => $4))
       and (codes_window_at is null or codes_window_at < now() - interval '24 hours' or codes_sent < $5)
     returning id`, [email, codeHash(email, code), CODE_MINUTES, RESEND_AFTER_SECONDS, CODES_PER_DAY]));
  if (!sent) return "check_email"; // one was sent moments ago, or too many today: same answer, nothing sent
  try {
    await clients.email.send(codeEmail(email, code));
  } catch (e: any) {
    console.error("waitlist: code email failed", String(e?.message ?? e).slice(0, 200)); // never the address
    // Let them ask again straight away.
    await withAdmin((db) => db.query("update waitlist set code_hash = null, code_sent_at = null, codes_sent = greatest(codes_sent - 1, 0) where id = $1", [sent.id]));
    return "error";
  }
  await withAdmin((db) => audit(db, { actor: "website", action: "waitlist.code_sent", entity: "waitlist", entityId: sent.id }));
  return "check_email";
}

export type VerifyOutcome = "verified" | "wrong";

/**
 * Checks the 6-digit code. Right: the email is confirmed, a referral (if they came from another business's link)
 * is recorded, and the welcome series starts. Wrong, run out, 5 wrong tries, or an address that isn't on the list:
 * all get the same answer.
 */
export async function verifyWaitlist(body: Record<string, unknown>): Promise<VerifyOutcome> {
  const email = cleanEmail(body.email);
  const code = typeof body.code === "string" ? body.code.replace(/\s/g, "") : "";
  if (!validEmail(email) || !/^\d{6}$/.test(code)) return "wrong";

  const done = await withAdmin(async (db) => {
    const r = await one<{ id: string; code_hash: string | null; verified_at: string | null; unsubscribed_at: string | null; ref: string | null }>(db,
      `select id, code_hash, verified_at, unsubscribed_at, ref from waitlist
       where email = $1 and code_hash is not null and code_expires_at > now() and code_attempts < $2 for update`, [email, CODE_TRIES]);
    if (!r?.code_hash) return undefined;
    const a = Buffer.from(r.code_hash), b = Buffer.from(codeHash(email, code));
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      await db.query("update waitlist set code_attempts = code_attempts + 1 where id = $1", [r.id]);
      return undefined;
    }
    const firstTime = !r.verified_at;
    await db.query(
      `update waitlist set code_hash = null, code_expires_at = null, verify_required = true, verified_at = coalesce(verified_at, now()),
         welcome_next_at = case when $2 and unsubscribed_at is null then now() else welcome_next_at end
       where id = $1`, [r.id, firstTime]);
    if (firstTime) await audit(db, { actor: "website", action: "waitlist.verified", entity: "waitlist", entityId: r.id });
    return { id: r.id, firstTime, ref: r.ref };
  });
  if (!done) return "wrong";
  if (done.firstTime) {
    if (done.ref) await recordReferral(done.id, done.ref, email);
    // Send the first welcome now rather than at the next sweep. If the queue is down, the sweep still gets it.
    await enqueue("welcome_emails", {}, { jobKey: "welcome_emails", maxAttempts: 1 }).catch(() => {});
  }
  return "verified";
}

/** The link in every welcome email. No expiry: an unsubscribe link should always work. */
export const unsubscribeUrl = (waitlistId: string) => `${env.siteUrl}/waitlist/unsubscribe?t=${encodeURIComponent(sign({ k: "unsub", w: waitlistId }))}`;

/** Stops the welcome emails for good. True if the link was genuine (even if they'd already unsubscribed). */
export async function unsubscribe(token: string): Promise<boolean> {
  const p = verify<{ k?: string; w?: string; exp?: number }>(token);
  if (p?.k !== "unsub" || typeof p.w !== "string" || !/^[0-9a-f-]{36}$/.test(p.w)) return false;
  await withAdmin(async (db) => {
    const r = await one(db, "update waitlist set unsubscribed_at = now(), welcome_next_at = null where id = $1 and unsubscribed_at is null returning id", [p.w]);
    if (r) await audit(db, { actor: "website", action: "waitlist.unsubscribed", entity: "waitlist", entityId: p.w });
  });
  return true;
}

/**
 * Sends the welcome emails that are due (run every few minutes by the worker, and straight after someone confirms).
 * Each one is claimed for 15 minutes first, so two workers never send the same email; a failed send is tried again
 * when the claim runs out. The series stops for anyone who has unsubscribed or is already on a business.
 */
export async function sendDueWelcomes(limit = 50): Promise<{ sent: number; stopped: number; failed: number }> {
  const out = { sent: 0, stopped: 0, failed: 0 };
  if (!env.emailReady) return out;
  const due = await withAdmin((db) => many<{ id: string; email: string; welcome_step: number; verified_at: string; set_up: boolean }>(db,
    `update waitlist w set welcome_next_at = now() + interval '15 minutes'
     where w.id in (select id from waitlist where welcome_next_at <= now() and verified_at is not null and unsubscribed_at is null and welcome_step < 3
                    order by welcome_next_at limit $1 for update skip locked)
     returning w.id, w.email, w.welcome_step, w.verified_at,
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
    try {
      await clients.email.send(welcomeEmail(step, w.email, unsubscribeUrl(w.id)));
    } catch (e: any) {
      console.error("waitlist: welcome email failed", step, String(e?.message ?? e).slice(0, 200));
      out.failed++;
      continue;
    }
    const nextDays = (WELCOME_DELAYS_DAYS as readonly number[])[step]; // undefined after the last one
    await withAdmin(async (db) => {
      await db.query(
        `update waitlist set welcome_step = $2,
           welcome_next_at = case when $3::int is null then null else greatest(verified_at + make_interval(days => $3::int), now()) end
         where id = $1`, [w.id, step, nextDays ?? null]);
      await audit(db, { actor: "system", action: "waitlist.welcome_sent", entity: "waitlist", entityId: w.id, detail: { step } });
    });
    out.sent++;
  }
  return out;
}
