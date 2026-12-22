import type { Db } from "./db.js";
import { many, one } from "./db.js";
import type { Tenant } from "./types.js";
import { clients } from "./integrations/index.js";
import { getConnection, googleToken, microsoftToken, type Connection } from "./connections.js";
import type { CalendarEvent } from "./integrations/google.js";
import { addDaysLocal, isoWeekday, localToUtc, utcToLocal } from "./time.js";
import { env } from "./env.js";
import { audit } from "./audit.js";
import { bookingSystem, bookingSystemById, connectionProblem, personFor } from "./booking-systems.js";
import { BookingSystemError, pickType } from "./integrations/booking.js";
import { effectiveSchedule, effectiveQuoteDays, loadLocation } from "./locations.js";
import { filterQuoteSlots, hasQuoteDays, isQuoteService } from "./quote-days.js";

// Availability = working hours, minus busy time in the business's Google Calendar, minus our own open holds.
// Holds are written to Google as tentative events too, so the owner sees them in their diary.
// With a booking system connected (Cliniko, Halaxy, Calendly), its own free times replace working hours, and the
// booking is made there once the customer picks a time.

export interface Slot { start: string; end: string; day?: string }   // local wall-clock in tenant timezone

const DAY = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** The business's diary: Google Calendar or Outlook (Microsoft 365). */
export async function calendarConnection(db: Db): Promise<Connection | undefined> {
  return (await getConnection(db, "google_calendar")) ?? (await getConnection(db, "outlook_calendar"));
}

/** The same four diary actions, whichever calendar it is. */
interface Diary {
  busy(fromIso: string, toIso: string): Promise<{ start: string; end: string }[]>;
  insert(ev: CalendarEvent): Promise<{ id: string }>;
  patch(id: string, p: Partial<CalendarEvent>): Promise<void>;
  remove(id: string): Promise<void>;
}
/** `calendarId` is a location's own Google Calendar; without it the business's connected calendar is used. */
export async function diary(db: Db, conn: Connection, calendarId?: string | null): Promise<Diary> {
  if (conn.kind === "outlook_calendar") {
    const t = await microsoftToken(db, conn);
    const m = clients.microsoft;
    return { busy: (f, to) => m.busy(t, f, to), insert: (ev) => m.insertEvent(t, ev), patch: (id, p) => m.patchEvent(t, id, p), remove: (id) => m.deleteEvent(t, id) };
  }
  const t = await googleToken(db, conn);
  const g = clients.google;
  const cal = calendarId || conn.external_id;
  return { busy: (f, to) => g.freeBusy(t, cal, f, to), insert: (ev) => g.insertEvent(t, cal, ev), patch: (id, p) => g.patchEvent(t, cal, id, p), remove: (id) => g.deleteEvent(t, cal, id) };
}

/** Can we offer real free times? Needs Google Calendar or a booking system. */
export async function canOfferTimes(db: Db): Promise<boolean> {
  return !!(await calendarConnection(db)) || !!(await bookingSystem(db));
}

export async function availability(
  db: Db, tenant: Tenant, now: Date,
  args: { durationMinutes: number; fromDate?: string; toDate?: string; limit?: number; service?: string; locationId?: string | null },
): Promise<Slot[]> {
  const conn = await calendarConnection(db);
  const sys = await bookingSystem(db);
  if (!conn && !sys) return [];
  const tz = tenant.settings.timezone;
  // A location's own hours, slot length and calendar win over the business's; a location with none uses the business's.
  const loc = args.locationId ? await loadLocation(db, args.locationId) : undefined;
  const sched = effectiveSchedule(tenant, loc);
  const ownCalendar = conn?.kind === "google_calendar" ? loc?.settings.calendarId : undefined;
  const nowLocal = utcToLocal(now, tz);
  const fromDate = args.fromDate && args.fromDate > nowLocal.slice(0, 10) ? args.fromDate : nowLocal.slice(0, 10);
  // Quote / measure-up visits are only offered on the owner's quote days (fitting jobs are not touched). The look-ahead
  // is three weeks for them, so a fortnightly quote day still shows up. None set means quote visits behave as before.
  const quoteDays = isQuoteService(args.service) ? effectiveQuoteDays(tenant, loc) : undefined;
  const onQuoteDay = (sl: Slot) => !hasQuoteDays(quoteDays) || filterQuoteSlots(quoteDays, [sl]).length > 0;
  const toDate = args.toDate ?? addDaysLocal(nowLocal, hasQuoteDays(quoteDays) ? 21 : 14);
  const rangeStart = localToUtc(fromDate + "T00:00", tz);
  const rangeEnd = localToUtc(addDaysLocal(toDate, 1) + "T00:00", tz);

  const busyGoogle = conn ? await (await diary(db, conn, ownCalendar)).busy(rangeStart.toISOString(), rangeEnd.toISOString()) : [];
  const busyHolds = await many<{ start_at: Date; end_at: Date }>(db,
    // Holds in a location's own calendar only block that location; the shared business diary is blocked by all of them.
    `select start_at, end_at from holds where status in ('held', 'confirmed') and end_at > $1 and start_at < $2
       and ($3::text is null or calendar_id = $3 or location_id = $4)`, [rangeStart, rangeEnd, ownCalendar ?? null, args.locationId ?? null]);
  const busy = [
    ...busyGoogle.map((b) => [Date.parse(b.start), Date.parse(b.end)]),
    ...busyHolds.map((h) => [h.start_at.getTime(), h.end_at.getTime()]),
  ];

  const earliest = now.getTime() + 2 * 3600_000;     // nothing in the next two hours
  const slots: Slot[] = [];

  if (sys) {
    const type = pickType(sys.cfg, args.durationMinutes, args.service);
    if (!type) return [];
    const dur = type.durationMinutes * 60_000;
    let starts: string[];
    try {
      starts = await sys.client.availableTimes(sys.creds, sys.cfg,
        { typeId: type.id, durationMinutes: type.durationMinutes, fromIso: rangeStart.toISOString(), toIso: rangeEnd.toISOString() });
    } catch (e: any) {
      // Offer no times rather than fail the whole reply: the owner arranges it, and Connections shows the problem.
      await connectionProblem(db, sys.connId, String(e?.message ?? e));
      return [];
    }
    for (const iso of starts) {
      const s = Date.parse(iso);
      if (s < earliest || busy.some(([b0, b1]) => s < b1 && s + dur > b0)) continue;
      const startLocal = utcToLocal(new Date(s), tz);
      const sl = { start: startLocal, end: utcToLocal(new Date(s + dur), tz), day: DAY[isoWeekday(startLocal.slice(0, 10))] };
      if (!onQuoteDay(sl)) continue;
      slots.push(sl);
      if (slots.length >= (args.limit ?? 40)) break;
    }
    return slots;
  }

  const dur = args.durationMinutes * 60_000;
  const { days, start, end } = sched.workingHours;
  for (let d = fromDate; d <= toDate; d = addDaysLocal(d, 1)) {
    const dow = isoWeekday(d);
    if (!days.includes(dow)) continue;
    const open = localToUtc(`${d}T${start}`, tz).getTime();
    const close = localToUtc(`${d}T${end}`, tz).getTime();
    for (let s = open; s + dur <= close; s += sched.slotMinutes * 60_000) {
      if (s < earliest) continue;
      if (busy.some(([b0, b1]) => s < b1 && s + dur > b0)) continue;
      const sl = { start: utcToLocal(new Date(s), tz), end: utcToLocal(new Date(s + dur), tz), day: DAY[dow] };
      if (!onQuoteDay(sl)) continue;
      slots.push(sl);
      if (slots.length >= (args.limit ?? 40)) return slots;
    }
  }
  return slots;
}

export async function isFree(db: Db, tenant: Tenant, now: Date, slot: Slot, locationId?: string | null): Promise<boolean> {
  const tz = tenant.settings.timezone;
  const dur = Math.round((localToUtc(slot.end, tz).getTime() - localToUtc(slot.start, tz).getTime()) / 60_000);
  if (!(dur > 0)) return false;
  const day = slot.start.slice(0, 10);
  const free = await availability(db, tenant, now, { durationMinutes: dur, fromDate: day, toDate: day, limit: 200, locationId });
  return free.some((f) => f.start === slot.start.slice(0, 16));
}

/** Holds a slot: a tentative event in Google Calendar plus a hold row that expires if the customer doesn't pick it. */
export async function createHold(
  db: Db, tenant: Tenant,
  h: { conversationId: string; contactId: string; contactName?: string; service?: string; slot: Slot; locationId?: string | null },
): Promise<string> {
  const conn = await calendarConnection(db);
  const sys = await bookingSystem(db);
  if (!conn && !sys) throw new Error("No calendar or booking system connected");
  const tz = tenant.settings.timezone;
  const startAt = localToUtc(h.slot.start, tz);
  const endAt = localToUtc(h.slot.end, tz);
  const type = sys ? pickType(sys.cfg, Math.round((endAt.getTime() - startAt.getTime()) / 60_000), h.service) : undefined;
  const loc = h.locationId ? await loadLocation(db, h.locationId) : undefined;
  const calendarId = conn?.kind === "google_calendar" ? loc?.settings.calendarId ?? null : null;
  const row = await one<{ id: string }>(db,
    `insert into holds (tenant_id, conversation_id, contact_id, calendar_connection_id, booking_connection_id, external_type_id, service, start_at, end_at, expires_at, location_id, calendar_id)
     values (app_current_tenant(), $1, $2, $3, $4, $5, $6, $7, $8, now() + make_interval(hours => $9), $10, $11) returning id`,
    [h.conversationId, h.contactId, conn?.id ?? null, sys?.connId ?? null, type?.id ?? null, h.service ?? null, startAt, endAt, env.holdHours, h.locationId ?? null, calendarId]);
  if (!conn) {
    // The booking system has no "pencilled in" state: the time is kept free here until the customer picks.
    await audit(db, { tenantId: tenant.id, actor: "system", action: "booking.held", entity: "hold", entityId: row!.id });
    return row!.id;
  }
  const ev = await (await diary(db, conn, calendarId)).insert({
    summary: `HELD: ${h.service ?? "Appointment"} – ${h.contactName ?? "customer"}`,
    description: "Held automatically while the customer chooses a time. Released if not chosen.",
    start: { dateTime: h.slot.start + ":00", timeZone: tz },
    end: { dateTime: h.slot.end + ":00", timeZone: tz },
    status: "tentative",
    extendedProperties: { private: { holdId: row!.id } },
  });
  await db.query("update holds set calendar_event_id = $2 where id = $1", [row!.id, ev.id]);
  await audit(db, { tenantId: tenant.id, actor: "system", action: "booking.held", entity: "hold", entityId: row!.id });
  return row!.id;
}

/**
 * The customer picked a time. With a booking system, the booking is made there first; if that fails the hold stays
 * as it was and a BookingSystemError says why, so the owner can sort it out.
 */
export async function confirmHold(db: Db, holdId: string, contactName?: string, timezone = "Europe/London"): Promise<void> {
  const hold = await one(db, "select h.*, c.external_id as calendar_id from holds h left join channel_connections c on c.id = h.calendar_connection_id where h.id = $1", [holdId]);
  if (!hold) throw new Error("Hold not found");
  if (hold.booking_connection_id && !hold.external_booking_id) {
    const sys = await bookingSystemById(db, hold.booking_connection_id);
    if (!sys) throw new BookingSystemError("The booking system was disconnected, so the booking couldn't be made.");
    if (!hold.external_type_id) throw new BookingSystemError(`No ${sys.name} appointment type matches this service.`);
    try {
      const made = await sys.client.book(sys.creds, sys.cfg, {
        typeId: hold.external_type_id, startIso: hold.start_at.toISOString(), endIso: hold.end_at.toISOString(), timezone,
        person: await personFor(db, hold.contact_id),
      });
      await db.query("update holds set external_booking_id = $2 where id = $1", [holdId, made.id]);
      await audit(db, { tenantId: hold.tenant_id, actor: "system", action: "booking.made_in_system", entity: "hold", entityId: holdId, detail: { system: sys.kind } });
    } catch (e: any) {
      const message = e instanceof BookingSystemError ? e.message : `${sys.name} didn't take the booking.`;
      await audit(db, { tenantId: hold.tenant_id, actor: "system", action: "booking.system_failed", entity: "hold", entityId: holdId, detail: { system: sys.kind } });
      throw new BookingSystemError(message);
    }
  }
  const conn = hold.calendar_connection_id ? await one<Connection>(db, "select * from channel_connections where id = $1", [hold.calendar_connection_id]) : undefined;
  if (conn && hold.calendar_event_id) {
    await (await diary(db, conn, hold.calendar_id)).patch(hold.calendar_event_id, {
      summary: `${hold.service ?? "Appointment"} – ${contactName ?? "customer"}`, status: "confirmed",
    });
  }
  await db.query("update holds set status = 'confirmed', expires_at = null where id = $1", [holdId]);
  await audit(db, { tenantId: hold.tenant_id, actor: "system", action: "booking.confirmed", entity: "hold", entityId: holdId });
  // Release the other times we offered this customer.
  const others = await many(db, "select id from holds where conversation_id = $1 and status = 'held' and id <> $2", [hold.conversation_id, holdId]);
  for (const o of others) await releaseHold(db, o.id, "released");
}

export async function releaseHold(db: Db, holdId: string, status: "released" | "expired" | "cancelled"): Promise<void> {
  const hold = await one(db, "select * from holds where id = $1", [holdId]);
  if (!hold || !["held", "confirmed"].includes(hold.status)) return;
  if (hold.external_booking_id && hold.booking_connection_id) {
    // A booking already made in the business's system is cancelled there too.
    const sys = await bookingSystemById(db, hold.booking_connection_id);
    try {
      if (!sys) throw new Error("disconnected");
      await sys.client.cancel(sys.creds, sys.cfg, hold.external_booking_id);
      await audit(db, { tenantId: hold.tenant_id, actor: "system", action: "booking.cancelled_in_system", entity: "hold", entityId: holdId, detail: { system: sys.kind } });
    } catch (e: any) {
      await audit(db, { tenantId: hold.tenant_id, actor: "system", action: "booking.cancel_in_system_failed", entity: "hold", entityId: holdId });
      if (sys) await connectionProblem(db, sys.connId, `Couldn't cancel a booking in ${sys.name}: please cancel it there yourself. (${String(e?.message ?? e).slice(0, 200)})`);
    }
  }
  if (hold.calendar_event_id && hold.calendar_connection_id) {
    const conn = await one<Connection>(db, "select * from channel_connections where id = $1", [hold.calendar_connection_id]);
    if (conn) {
      try {
        await (await diary(db, conn, hold.calendar_id)).remove(hold.calendar_event_id);
      } catch { /* already gone from the diary: fine */ }
    }
  }
  await db.query("update holds set status = $2 where id = $1", [holdId, status]);
}

export async function openHolds(db: Db, conversationId: string, tz: string) {
  const rows = await many(db, "select id, service, start_at, end_at, status from holds where conversation_id = $1 and status in ('held', 'confirmed') order by start_at", [conversationId]);
  return rows.map((r) => ({ holdId: r.id, service: r.service, status: r.status, start: utcToLocal(r.start_at, tz), end: utcToLocal(r.end_at, tz) }));
}
