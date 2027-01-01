import { addDaysLocal, isoWeekday } from "./time.js";

/** Which days the owner does quote / measure-up visits. Pure rules: nothing here reads the diary or sends anything. */
export interface QuoteDays {
  /** Every week on these days (1=Mon..7=Sun). */
  weekly?: number[];
  /** Every nth week on a day, counted from a start date (a local date, YYYY-MM-DD). */
  everyNthWeek?: { weeks: number; day: number; from: string }[];
  /** Specific local dates the owner has marked. */
  dates?: string[];
  /** Optional window on quote days, "HH:MM". Left out means the normal working hours. */
  window?: { start: string; end: string };
}

/** True when any rule is set. No rules means quote visits behave as before. */
export function hasQuoteDays(q?: QuoteDays | null): boolean {
  return !!q && ((q.weekly?.length ?? 0) > 0 || (q.everyNthWeek?.length ?? 0) > 0 || (q.dates?.length ?? 0) > 0);
}

/** Whole days between two local dates (b - a). */
function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000);
}

/** Is this local date a quote day? With no rules set, every day is (so nothing changes for businesses that haven't set any). */
export function isQuoteDay(q: QuoteDays | null | undefined, date: string): boolean {
  if (!hasQuoteDays(q)) return true;
  if (q!.dates?.includes(date)) return true;
  const dow = isoWeekday(date);
  if (q!.weekly?.includes(dow)) return true;
  // Weeks are counted in blocks of seven days from the start date; the first block counts as week one.
  return (q!.everyNthWeek ?? []).some((r) => {
    const gap = daysBetween(r.from, date);
    return r.day === dow && gap >= 0 && Math.floor(gap / 7) % r.weeks === 0;
  });
}

/** Local dates from `from` to `to` inclusive that are quote days. */
export function quoteDaysBetween(q: QuoteDays | null | undefined, from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDaysLocal(d, 1)) if (isQuoteDay(q, d)) out.push(d);
  return out;
}

/** Keep only slots that fall on a quote day and inside the optional window. Slots are local wall-clock ("YYYY-MM-DDTHH:MM"). */
export function filterQuoteSlots<S extends { start: string; end: string }>(q: QuoteDays | null | undefined, slots: S[]): S[] {
  if (!hasQuoteDays(q)) return slots;
  return slots.filter((s) => {
    if (!isQuoteDay(q, s.start.slice(0, 10))) return false;
    if (!q!.window) return true;
    return s.start.slice(11, 16) >= q!.window.start && s.end.slice(11, 16) <= q!.window.end;
  });
}

/** Is this service a quote / measure-up visit? Decided here, not by the agent, from the service name. */
export function isQuoteService(service?: string | null): boolean {
  return !!service && /\b(quote|quotation|measure|measuring|measure-up|survey|estimate|estimating)\b/i.test(service);
}
