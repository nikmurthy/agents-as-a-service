// The business's own booking system (Cliniko, Halaxy, Calendly): free times come from it, and bookings are made in it.
// Each system gets a small client with the same shape, registered in `clients` so tests can use fakes.

export type BookingKind = "cliniko" | "halaxy" | "calendly";
export const BOOKING_KINDS: BookingKind[] = ["cliniko", "halaxy", "calendly"];
export const BOOKING_NAMES: Record<BookingKind, string> = { cliniko: "Cliniko", halaxy: "Halaxy", calendly: "Calendly" };

/** An appointment type (Cliniko) or event type (Calendly). Halaxy has none: any length is asked for. */
export interface BookingType { id: string; name: string; durationMinutes: number }
export interface BookingPerson { firstName: string; lastName: string; email?: string; phone?: string }

/** What the owner typed when connecting. Stored encrypted. */
export type BookingCreds = Record<string, string>;
/** Non-secret settings worked out when connecting (account, practitioner, types...). Stored in config. */
export interface BookingConfig {
  account: string;           // shown to the owner, e.g. "Bristol Physio – Dr Jo Smith"
  externalId: string;        // unique per account
  types: BookingType[];
  [k: string]: unknown;
}

export class BookingSystemError extends Error {}

export interface BookingSystemClient {
  /** Checks the details work and reads what we need. Throws BookingSystemError with a plain message for the owner. */
  connect(creds: BookingCreds, opts: Record<string, string | undefined>): Promise<BookingConfig>;
  /** Free start times (UTC ISO) for this type between two instants. */
  availableTimes(creds: BookingCreds, cfg: BookingConfig, a: { typeId: string; durationMinutes: number; fromIso: string; toIso: string }): Promise<string[]>;
  book(creds: BookingCreds, cfg: BookingConfig, a: { typeId: string; startIso: string; endIso: string; timezone: string; person: BookingPerson }): Promise<{ id: string }>;
  cancel(creds: BookingCreds, cfg: BookingConfig, id: string): Promise<void>;
}

/** The type to use for a service: same name first, then same length. Halaxy takes any length. */
export function pickType(cfg: BookingConfig, durationMinutes: number, service?: string): BookingType | undefined {
  if (cfg.anyLength) return { id: String(durationMinutes), name: service ?? "Appointment", durationMinutes };
  const live = cfg.types;
  const s = service?.trim().toLowerCase();
  return (s ? live.find((t) => t.name.toLowerCase() === s) ?? live.find((t) => t.name.toLowerCase().includes(s) || s.includes(t.name.toLowerCase())) : undefined)
    ?? live.find((t) => t.durationMinutes === durationMinutes);
}

/** Splits [from, to) into windows no longer than `days` (Cliniko and Calendly allow 7 days per request). */
export function windows(fromIso: string, toIso: string, days = 7): [string, string][] {
  const out: [string, string][] = [];
  for (let a = Date.parse(fromIso), end = Date.parse(toIso); a < end; a += days * 86400_000) {
    out.push([new Date(a).toISOString(), new Date(Math.min(a + days * 86400_000, end)).toISOString()]);
  }
  return out;
}

export function splitName(name?: string | null): { firstName: string; lastName: string } {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { firstName: "Customer", lastName: "Unknown" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "Unknown" };
  return { firstName: parts.slice(0, -1).join(" "), lastName: parts[parts.length - 1] };
}

export const USER_AGENT = "HeyWorkBot (hello@heyworkbot.com)";

export async function http(url: string, init: RequestInit & { what: string }): Promise<any> {
  const res = await fetch(url, init);
  if (res.status === 401 || res.status === 403) throw new BookingSystemError(`${init.what} didn't accept the key or token. Check it and connect again.`);
  if (!res.ok) throw new BookingSystemError(`${init.what} said ${res.status}: ${(await res.text()).slice(0, 200)}`);
  if (res.status === 204) return undefined;
  const text = await res.text();
  return text ? JSON.parse(text) : undefined;
}
