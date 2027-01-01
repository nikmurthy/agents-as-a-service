import { z } from "zod";
import { USE_CASE_IDS } from "./use-cases.js";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour time like 08:30");
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

const replyRoute = z.enum(["whatsapp", "email", "checkatrade_message", "sms", "phone", "facebook", "instagram"]);
const channel = z.enum(["email", "whatsapp", "web_form", "checkatrade", "sms", "facebook", "instagram"]);

const timezone = z.string().refine((tz) => {
  try { new Intl.DateTimeFormat("en-GB", { timeZone: tz }); return true; } catch { return false; }
}, "Not a known timezone, e.g. Europe/London");

/** Days the owner does quote / measure-up visits (business-wide, or one location's own). */
export const quoteDaysSchema = z.object({
  weekly: z.array(z.number().int().min(1).max(7)).max(7).optional(),
  everyNthWeek: z.array(z.object({
    weeks: z.number().int().min(2, "Use 2 or more weeks").max(12),
    day: z.number().int().min(1).max(7),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-01-03"),
  })).max(7).optional(),
  dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-01-03")).max(400).optional(),
  window: z.object({ start: time, end: time }).refine((w) => minutes(w.end) > minutes(w.start), { message: "The window must end after it starts", path: ["end"] }).optional(),
});

/** One schema for the settings form and the API. Mirrors TenantSettings in types.ts. */
export const tenantSettingsSchema = z.object({
  tone: z.string().trim().min(1, "Describe the tone of voice").max(1000),
  signOff: z.string().trim().min(1, "Add a sign-off").max(100),
  timezone,
  services: z.array(z.object({
    name: z.string().trim().min(1, "Every service needs a name").max(120),
    /** Only used to offer booking times; left out for businesses that don't book from a diary (DEFAULT_SERVICE_MINUTES). */
    durationMinutes: z.number().int().min(5, "At least 5 minutes").max(24 * 60).nullish().transform((v) => v ?? undefined),
    price: z.string().trim().max(200).optional(),
  })).max(100),
  /** No longer written: price-guide items are saved as services with a price. Still read so older businesses keep their ranges. */
  priceGuide: z.array(z.object({
    item: z.string().trim().min(1).max(120),
    range: z.string().trim().min(1).max(120),
  })).max(100).optional(),
  replyGuidance: z.string().trim().max(4000).optional(),
  /** No longer used: replies always go back the way the customer got in touch. Kept so older settings still save. */
  replyVia: z.partialRecord(channel, z.array(replyRoute)).optional(),
  workingHours: z.object({
    days: z.array(z.number().int().min(1).max(7)).min(1, "Pick at least one working day"),
    start: time,
    end: time,
  }).refine((h) => minutes(h.end) > minutes(h.start), { message: "Working hours must end after they start", path: ["end"] }),
  serviceArea: z.array(z.string().trim().min(1).max(10)).max(500).optional(),
  /** Days the owner does quote / measure-up visits. None set means quote visits are offered on any working day, as before. */
  quoteDays: quoteDaysSchema.optional(),
  escalationName: z.string().trim().min(1).max(100),
  spotCheckEvery: z.number().int().min(1, "1 means every reply is checked").max(100),
  reviewerPassScore: z.number().min(1).max(5),
  checkatradeSenders: z.array(z.string().trim().toLowerCase().email("Not a valid email address")).max(20).optional(),
  retentionDays: z.number().int().min(7, "At least 7 days").max(3650).optional(),
  /** Message text tagged as health or about a child is deleted sooner than the rest. Default 90 days. */
  sensitiveRetentionDays: z.number().int().min(1, "At least 1 day").max(3650).optional(),
  /** Where the business buys materials. Settings only: nothing is sent to a supplier by this. The email never goes to an agent. */
  suppliers: z.array(z.object({
    id: z.string().trim().regex(/^[a-z0-9-]{1,40}$/, "Use letters, numbers and hyphens"),
    name: z.string().trim().min(1, "Every supplier needs a name").max(120),
    orderEmail: z.string().trim().toLowerCase().email("Not a valid email address").max(200),
  })).max(20).optional(),
  /** The usual materials for a service, keyed by service name. */
  materials: z.record(z.string(), z.array(z.object({
    item: z.string().trim().min(1, "Every material needs a name").max(120),
    quantity: z.number().positive("Quantity must be more than 0").max(100000),
    unit: z.string().trim().min(1).max(30),
    supplierId: z.string().trim().min(1, "Pick a supplier"),
  })).max(50)).optional(),
}).strict().superRefine((v, ctx) => {
  const ids = new Set<string>();
  (v.suppliers ?? []).forEach((sp, i) => {
    if (ids.has(sp.id)) ctx.addIssue({ code: "custom", path: ["suppliers", i, "id"], message: "Two suppliers share an id" });
    ids.add(sp.id);
  });
  const services = new Set(v.services.map((x) => x.name));
  for (const [service, lines] of Object.entries(v.materials ?? {})) {
    if (!services.has(service)) ctx.addIssue({ code: "custom", path: ["materials", service], message: `"${service}" is not one of your services` });
    lines.forEach((l, i) => {
      if (!ids.has(l.supplierId)) ctx.addIssue({ code: "custom", path: ["materials", service, i, "supplierId"], message: "That supplier is not in your list" });
    });
  }
});

export type SettingsInput = z.infer<typeof tenantSettingsSchema>;

/** "Smith Plumbing & Sons!" → "smith-plumbing-sons". Accents are dropped, anything else becomes a hyphen. */
export function slugify(text: string): string {
  return text
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

export const newBusinessSchema = z.object({
  slug: z.preprocess((v) => (typeof v === "string" ? slugify(v) : v),
    z.string().regex(/^[a-z0-9-]{3,40}$/, "Use at least 3 letters or numbers for the short name (for example smith-plumbing)")),
  name: z.string().trim().min(1).max(120),
  pack: z.enum(["flooring", "trades", "practitioner"]),
  owner: z.object({
    name: z.string().trim().min(1).max(120),
    email: z.string().trim().email("They sign in with their email"),
    whatsapp: z.string().trim().min(6).max(30).optional(),
  }),
  useCases: z.array(z.enum(["answer_enquiries", "book_appointments"])).optional(),
});

export const USE_CASES = USE_CASE_IDS;

/** Flows → Reply. Kept apart from the Settings form, which leaves it untouched. */
export const replyStyleSchema = z.object({
  preset: z.enum(["friendly", "professional", "brief", "custom"]).optional(),
  greeting: z.enum(["hi", "hello", "dear"]).optional(),
  length: z.enum(["short", "medium", "detailed"]).optional(),
  emoji: z.enum(["never", "sometimes"]).optional(),
  spelling: z.enum(["british", "american"]).optional(),
  avoid: z.string().trim().max(500).optional(),
  examples: z.array(z.string().trim().max(1500, "Keep each example under 1,500 characters")).max(3, "Up to three examples").optional(),
}).strict();

/** Example replies go to the AI as style only: take out email addresses and phone numbers first. */
export function scrubExample(text: string): string {
  return text
    .replace(/[^\s<>(),;:]+@[^\s<>(),;:]+\.[a-z]{2,}/gi, "[email]")
    .replace(/(?:\+44\s?|\b0)\d(?:[\s-]?\d){8,9}\b/g, "[phone]")
    .trim();
}
