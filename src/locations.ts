import { z } from "zod";
import type { Db } from "./db.js";
import { many, one } from "./db.js";
import { audit } from "./audit.js";
import { env } from "./env.js";
import { clients } from "./integrations/index.js";
import type { Location, LocationSettings, Tenant } from "./types.js";
import { quoteDaysSchema } from "./settings-schema.js";
import type { QuoteDays } from "./quote-days.js";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour time like 08:30");
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** What one location may set for itself. Empty or missing means "use the business setting". */
export const locationSettingsSchema = z.object({
  workingHours: z.object({
    days: z.array(z.number().int().min(1).max(7)).min(1, "Pick at least one working day"),
    start: time,
    end: time,
  }).refine((h) => minutes(h.end) > minutes(h.start), { message: "Working hours must end after they start", path: ["end"] }).optional(),
  slotMinutes: z.number().int().min(5, "At least 5 minutes").max(240).optional(),
  bookingUrl: z.string().trim().url("That doesn't look like a web address").max(500).optional(),
  phone: z.string().trim().min(6).max(30).optional(),
  whatsapp: z.string().trim().min(6).max(30).optional(),
  calendarId: z.string().trim().min(1).max(300).optional(),
  /** This location's own quote days. Left out means the business's. */
  quoteDays: quoteDaysSchema.optional(),
}).strict();

export const monthlyCapSchema = z.number().int().min(1, "A cap is at least 1 enquiry").max(100000).nullable();

export async function loadLocation(db: Db, locationId: string): Promise<Location | undefined> {
  return one<Location>(db, "select id, name, slug, timezone, active, is_default, settings, monthly_cap from locations where id = $1", [locationId]);
}

/** The location a conversation belongs to, or undefined when none is known. */
export async function locationOfConversation(db: Db, conversationId: string): Promise<string | undefined> {
  return (await one<{ location_id: string }>(db, "select location_id from conversations where id = $1", [conversationId]))?.location_id;
}

/** Hours, slot length and so on for one location: its own setting, else the business's. Code decides, not prompts. */
export function effectiveSchedule(tenant: Tenant, loc?: Pick<Location, "settings"> | null): { workingHours: Tenant["settings"]["workingHours"]; slotMinutes: number } {
  const s: LocationSettings = loc?.settings ?? {};
  return { workingHours: s.workingHours ?? tenant.settings.workingHours, slotMinutes: s.slotMinutes ?? 30 };
}

/** Quote days for one location: its own, else the business's. Undefined means none set (quote visits as before). */
export function effectiveQuoteDays(tenant: Tenant, loc?: Pick<Location, "settings"> | null): QuoteDays | undefined {
  return loc?.settings?.quoteDays ?? tenant.settings.quoteDays;
}

export async function updateLocationSettings(db: Db, tenantId: string, by: string, locationId: string, input: unknown): Promise<Location> {
  const settings = locationSettingsSchema.parse(input);
  const loc = await one<Location>(db,
    "update locations set settings = $2::jsonb where id = $1 returning id, name, slug, timezone, active, is_default, settings, monthly_cap",
    [locationId, JSON.stringify(settings)]);
  if (!loc) throw new Error("No such location");
  await audit(db, { tenantId, actor: by, action: "location.settings_changed", entity: "location", entityId: loc.id, detail: { fields: Object.keys(settings) } });
  return loc;
}

export async function setLocationCap(db: Db, tenantId: string, by: string, locationId: string, cap: number | null): Promise<void> {
  const v = monthlyCapSchema.parse(cap);
  const r = await db.query("update locations set monthly_cap = $2 where id = $1", [locationId, v]);
  if (!r.rowCount) throw new Error("No such location");
  await audit(db, { tenantId, actor: by, action: "location.cap_set", entity: "location", entityId: locationId, detail: { capped: v !== null } });
}

// ------------------------------------------------------------------ enquiry counts and caps

/** Enquiries (whole conversations) this month for the whole business: this is what the allowance is measured against. */
export async function businessEnquiriesThisMonth(db: Db, tz = "Europe/London"): Promise<number> {
  return (await one<{ n: number }>(db,
    "select count(*)::int as n from conversations where (created_at at time zone $1) >= date_trunc('month', now() at time zone $1)", [tz]))!.n;
}

export async function locationEnquiriesThisMonth(db: Db, locationId: string, tz = "Europe/London"): Promise<number> {
  return (await one<{ n: number }>(db,
    "select count(*)::int as n from conversations where location_id = $2 and (created_at at time zone $1) >= date_trunc('month', now() at time zone $1)", [tz, locationId]))!.n;
}

/**
 * Called when a new enquiry has been opened at a location. Nothing is stopped: the enquiry past the cap is flagged
 * (`over_cap`) and the owners are told, once, when the cap is first reached. The business total still drives the allowance.
 */
export async function checkLocationCap(db: Db, tenantId: string, conversationId: string, locationId: string, tz = "Europe/London"): Promise<void> {
  const loc = await one<{ name: string; monthly_cap: number | null }>(db, "select name, monthly_cap from locations where id = $1", [locationId]);
  if (!loc?.monthly_cap) return;
  const used = await locationEnquiriesThisMonth(db, locationId, tz);
  if (used < loc.monthly_cap) return;
  if (used === loc.monthly_cap) {
    await audit(db, { tenantId, actor: "system", action: "location.cap_reached", entity: "location", entityId: locationId, detail: { cap: loc.monthly_cap } });
    await tellOwnersCapReached(db, loc.name, loc.monthly_cap);
    return;
  }
  await db.query("update conversations set over_cap = true where id = $1", [conversationId]);
  await audit(db, { tenantId, actor: "system", action: "location.over_cap", entity: "conversation", entityId: conversationId, detail: { cap: loc.monthly_cap } });
}

async function tellOwnersCapReached(db: Db, name: string, cap: number): Promise<void> {
  if (!env.emailReady) return;
  const owners = await many<{ email: string; name: string }>(db, "select email, name from tenant_members where role = 'owner' and email is not null");
  for (const o of owners) {
    const first = String(o.name ?? "").split(" ")[0] || "there";
    const text = `Hi ${first},\n\n${name} has had its ${cap} enquiries for this month. Any more this month are still answered as normal, and are marked so you can see them.\n\nYour allowance is counted across the whole business: ${env.publicBaseUrl}/app/\n\nHeyWorkBot`;
    try { await clients.email.send({ to: o.email, subject: `${name} has reached its monthly enquiry limit`, text, html: `<p>Hi ${esc(first)},</p><p>${esc(name)} has had its ${cap} enquiries for this month. Any more this month are still answered as normal, and are marked so you can see them.</p><p>Your allowance is counted across the whole business. <a href="${esc(env.publicBaseUrl)}/app/">Open HeyWorkBot</a></p><p>HeyWorkBot</p>` }); }
    catch (e: any) { console.warn("Couldn't email the location cap notice:", String(e?.message ?? e).slice(0, 120)); }
  }
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// ------------------------------------------------------------------ who sees which location

export type StaffVisibility = "own_location" | "all_locations";

export async function staffVisibility(db: Db): Promise<StaffVisibility> {
  const v = (await one<{ staff_visibility: string }>(db, "select staff_visibility from tenants where id = app_current_tenant()"))?.staff_visibility;
  return v === "all_locations" ? "all_locations" : "own_location";
}

/** Locations a member is attached to: their main one plus any extras. */
export async function memberLocationIds(db: Db, memberId: string): Promise<string[]> {
  const rows = await many<{ id: string }>(db,
    `select location_id as id from tenant_members where id = $1
     union select location_id from member_locations where member_id = $1`, [memberId]);
  return rows.map((r) => r.id);
}

/**
 * Which locations this person may see: null means all of them. Owners and platform admins always see all; staff see their
 * own location(s) unless the business has switched to all_locations. Applied in the query, not just hidden in the screen.
 */
export async function visibleLocationIds(db: Db, who: { role: string; memberId: string | null }): Promise<string[] | null> {
  if (who.role !== "staff" || !who.memberId) return null;
  if ((await staffVisibility(db)) === "all_locations") return null;
  return memberLocationIds(db, who.memberId);
}

export async function setMemberLocations(db: Db, tenantId: string, by: string, memberId: string, locationIds: string[]): Promise<void> {
  const ids = [...new Set(locationIds)];
  if (!ids.length) throw new Error("A person needs at least one location");
  const ok = await many<{ id: string }>(db, "select id from locations where id = any($1::uuid[])", [ids]);
  if (ok.length !== ids.length) throw new Error("No such location");
  await db.query("update tenant_members set location_id = $2 where id = $1", [memberId, ids[0]]);
  await db.query("delete from member_locations where member_id = $1", [memberId]);
  for (const l of ids.slice(1)) {
    await db.query("insert into member_locations (tenant_id, member_id, location_id) values (app_current_tenant(), $1, $2)", [memberId, l]);
  }
  await audit(db, { tenantId, actor: by, action: "member.locations_set", entity: "member", entityId: memberId, detail: { count: ids.length } });
}
