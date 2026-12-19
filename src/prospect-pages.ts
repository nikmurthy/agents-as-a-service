import { z } from "zod";
import { many, one, withAdmin } from "./db.js";
import { randomToken } from "./crypto.js";
import { audit } from "./audit.js";

/**
 * Pre-built pages for prospects. Platform data (no tenant): only the server touches it, through withAdmin, and the
 * private link's token is the only access. Facts are text an admin pasted from the prospect's own public website or
 * listing, each with a label saying where it came from. Nothing is scraped here.
 */
export const prospectInput = z.object({
  businessName: z.string().trim().min(2).max(120),
  trade: z.string().trim().min(2).max(80),
  facts: z.array(z.object({ value: z.string().trim().min(1).max(500), source: z.string().trim().min(2).max(80) })).max(30).default([]),
  sampleEnquiries: z.array(z.object({ enquiry: z.string().trim().min(1).max(600), reply: z.string().trim().min(1).max(1200) })).max(5).default([]),
});
export type ProspectInput = z.infer<typeof prospectInput>;

export type ProspectPage = {
  id: string; token: string; business_name: string; trade: string; facts: { value: string; source: string }[];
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
