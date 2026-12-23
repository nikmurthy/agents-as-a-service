import { z } from "zod";
import { many, one, withAdmin } from "./db.js";
import { randomToken } from "./crypto.js";
import { audit } from "./audit.js";
import { createTenant } from "./onboarding.js";
import type { TenantSettings } from "./types.js";

/**
 * Pre-built pages for prospects. Platform data (no tenant): only the server touches it, through withAdmin, and the
 * private link's token is the only access. Facts are text an admin pasted from the prospect's own public website or
 * listing, each with a label saying where it came from. Nothing is scraped here.
 */
export const prospectInput = z.object({
  businessName: z.string().trim().min(2).max(120),
  trade: z.string().trim().min(2).max(80),
  facts: z.array(z.object({
    value: z.string().trim().min(1).max(500), source: z.string().trim().min(2).max(80),
    /** Optional: marks a fact as a service, the opening hours or the area, so "Make this mine" can carry it into set-up (HWB-042). */
    kind: z.enum(["service", "hours", "area"]).optional(),
    price: z.string().trim().max(200).optional(),
    hours: z.object({ days: z.array(z.number().int().min(1).max(7)).min(1), start: z.string().regex(/^\d{2}:\d{2}$/), end: z.string().regex(/^\d{2}:\d{2}$/) }).optional(),
  })).max(30).default([]),
  sampleEnquiries: z.array(z.object({ enquiry: z.string().trim().min(1).max(600), reply: z.string().trim().min(1).max(1200) })).max(5).default([]),
});
export type ProspectInput = z.infer<typeof prospectInput>;

export type ProspectFact = z.infer<typeof prospectInput>["facts"][number];

export type ProspectPage = {
  id: string; token: string; business_name: string; trade: string; facts: ProspectFact[];
  sample_enquiries: { enquiry: string; reply: string }[]; status: string; expires_at: Date; created_at: Date;
};

export async function createProspectPage(by: string, input: ProspectInput): Promise<ProspectPage> {
  const i = prospectInput.parse(input);
  return withAdmin(async (db) => {
    const row = await one<ProspectPage>(db,
      `insert into prospect_pages (token, business_name, trade, facts, sample_enquiries, created_by)
       values ($1, $2, $3, $4, $5, $6)
       returning id, token, business_name, trade, facts, sample_enquiries, status, expires_at, created_at`,
      [randomToken(24), i.businessName, i.trade, JSON.stringify(i.facts), JSON.stringify(i.sampleEnquiries), by]);
    // Ids only: no business name, facts or enquiry text in the audit log.
    await audit(db, { actor: by, action: "prospect_page.created", entity: "prospect_page", entityId: row!.id, detail: { facts: i.facts.length, samples: i.sampleEnquiries.length } });
    return row!;
  });
}

/** The page for a private link, or nothing once it has expired or been claimed. */
export async function pageByToken(token: string, now = new Date()): Promise<ProspectPage | undefined> {
  if (typeof token !== "string" || token.length < 24) return undefined;
  return withAdmin((db) => one<ProspectPage>(db,
    `select id, token, business_name, trade, facts, sample_enquiries, status, expires_at, created_at
     from prospect_pages where token = $1 and status in ('draft', 'sent') and expires_at > $2`, [token, now]));
}

export async function listProspectPages(): Promise<ProspectPage[]> {
  return withAdmin((db) => many<ProspectPage>(db,
    "select id, token, business_name, trade, facts, sample_enquiries, status, expires_at, created_at from prospect_pages order by created_at desc limit 200"));
}

/** Marks pages past their date as expired (run from the scheduled sweep). Returns how many. */
export async function expireOldPages(now = new Date()): Promise<number> {
  return withAdmin(async (db) => (await db.query("update prospect_pages set status = 'expired' where status in ('draft', 'sent') and expires_at <= $1", [now])).rowCount ?? 0);
}

/** HWB-015: corrections a prospect has sent about facts on their page. */
export type ProspectCorrection = { id: string; fact_key: string; note: string; created_at: Date };
export const MAX_CORRECTIONS_PER_PAGE = 20;
export const MAX_CORRECTION_NOTE = 500;

export async function listCorrections(pageId: string): Promise<ProspectCorrection[]> {
  return withAdmin((db) => many<ProspectCorrection>(db,
    "select id, fact_key, note, created_at from prospect_corrections where page_id = $1 order by created_at", [pageId]));
}

/**
 * Records "this is wrong" for one fact. The token must belong to a live page and `factKey` must be the position of a fact
 * on it. Not applied to anything by code: corrections are listed for the admin and passed on as the owner's own words
 * when they make the page theirs. The audit row holds ids only, never the note.
 */
export async function addCorrection(token: string, factKey: string, note: string): Promise<"ok" | "ended" | "invalid" | "too_many"> {
  const text = typeof note === "string" ? note.trim() : "";
  if (!text || text.length > MAX_CORRECTION_NOTE) return "invalid";
  const page = await pageByToken(token);
  if (!page) return "ended";
  if (typeof factKey !== "string" || !/^\d{1,3}$/.test(factKey) || Number(factKey) >= page.facts.length) return "invalid";
  return withAdmin(async (db) => {
    const n = Number((await one<{ n: string }>(db, "select count(*) as n from prospect_corrections where page_id = $1", [page.id]))!.n);
    if (n >= MAX_CORRECTIONS_PER_PAGE) return "too_many" as const;
    const row = await one<{ id: string }>(db, "insert into prospect_corrections (page_id, fact_key, note) values ($1, $2, $3) returning id", [page.id, factKey, text]);
    await audit(db, { actor: "prospect", action: "prospect_page.correction_added", entity: "prospect_page", entityId: page.id, detail: { correction: row!.id, fact: factKey } });
    return "ok" as const;
  });
}

/** The closest sector pack for a trade, decided here in code from the trade's words. Trades is the fallback. */
export function packForTrade(trade: string): "trades" | "flooring" | "practitioner" {
  const t = trade.toLowerCase();
  if (/floor|carpet|laminate|vinyl|tiler?\b/.test(t)) return "flooring";
  if (/hair|barber|beauty|nail|massage|physio|therap|clinic|osteo|chiropract|counsel|coach|tutor|dentist|aesthetic|lash|salon/.test(t)) return "practitioner";
  return "trades";
}

/** Settings carried over from the page's facts. Only what a fact is explicitly marked as; the rest stays as the pack's template. */
export function settingsFromFacts(facts: ProspectFact[]): Partial<TenantSettings> {
  const out: Partial<TenantSettings> = {};
  const services = facts.filter((f) => f.kind === "service").map((f) => ({ name: f.value.slice(0, 120), ...(f.price ? { price: f.price } : {}) }));
  if (services.length) out.services = services;
  const hours = facts.find((f) => f.kind === "hours" && f.hours)?.hours;
  if (hours && hours.end > hours.start) out.workingHours = hours;
  const area = facts.filter((f) => f.kind === "area").flatMap((f) => f.value.toUpperCase().split(/[^A-Z0-9]+/)).filter((d) => /^[A-Z]{1,2}\d[A-Z\d]?$/.test(d));
  if (area.length) out.serviceArea = [...new Set(area)].slice(0, 500);
  return out;
}

export type ClaimResult = { kind: "claimed"; tenantId: string } | { kind: "already" } | { kind: "invalid" };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const slugOf = (name: string, id: string) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "business"}-${id.slice(0, 6)}`;

/**
 * "Make this mine" (HWB-042). The page is taken first, in one update, so two presses can't both succeed; then the business
 * is created exactly as a normal one (status watching: nothing is sent, no automation). Sample enquiries are not copied
 * in as conversations. Audit has ids only. If creating the business fails, the page is released again.
 */
export async function claimProspectPage(token: string, owner: { name: string; email: string }, now = new Date()): Promise<ClaimResult> {
  const name = (owner.name ?? "").trim().slice(0, 100);
  const email = (owner.email ?? "").trim().toLowerCase();
  if (name.length < 2 || email.length > 254 || !EMAIL.test(email)) return { kind: "invalid" };
  if (typeof token !== "string" || token.length < 24) return { kind: "already" };
  const page = await withAdmin((db) => one<ProspectPage & { prev: string }>(db,
    `update prospect_pages p set status = 'claimed' from (select id, status as prev from prospect_pages where token = $1 and status in ('draft', 'sent') and expires_at > $2 for update) q
     where p.id = q.id returning p.id, p.token, p.business_name, p.trade, p.facts, p.sample_enquiries, p.status, p.expires_at, p.created_at, q.prev`, [token, now]));
  if (!page) return { kind: "already" };
  try {
    const t = await createTenant({
      slug: slugOf(page.business_name, page.id), name: page.business_name, pack: packForTrade(page.trade),
      owner: { name, email }, settings: settingsFromFacts(page.facts), by: "prospect_page",
    });
    await withAdmin(async (db) => {
      await db.query("update prospect_pages set claimed_tenant_id = $2 where id = $1", [page.id, t.id]);
      await db.query(`insert into waitlist (email, utm_source) values ($1, 'prospect_page') on conflict (email) do nothing`, [email]);
      await audit(db, { tenantId: t.id, actor: "prospect_page", action: "prospect_page.claimed", entity: "prospect_page", entityId: page.id });
    });
    return { kind: "claimed", tenantId: t.id };
  } catch (e) {
    await withAdmin((db) => db.query("update prospect_pages set status = $2 where id = $1 and claimed_tenant_id is null", [page.id, page.prev]));
    throw e;
  }
}
