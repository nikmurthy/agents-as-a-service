import type { Db } from "./db.js";
import { many, one, withTenant } from "./db.js";
import { decryptJson, encryptJson } from "./crypto.js";
import { clients } from "./integrations/index.js";
import { BOOKING_KINDS, BOOKING_NAMES, splitName, type BookingConfig, type BookingCreds, type BookingKind, type BookingPerson, type BookingSystemClient } from "./integrations/booking.js";
import { audit } from "./audit.js";

// The business's own booking system, when it has one. Free times are read from it and bookings are made in it,
// so the owner keeps working in Cliniko / Halaxy / Calendly as before.

export interface BookingSystem { connId: string; kind: BookingKind; name: string; client: BookingSystemClient; creds: BookingCreds; cfg: BookingConfig }

function load(row: any): BookingSystem {
  return {
    connId: row.id, kind: row.kind, name: BOOKING_NAMES[row.kind as BookingKind], client: clients.booking[row.kind as BookingKind],
    creds: decryptJson<BookingCreds>(row.secret_ciphertext), cfg: row.config,
  };
}

/** The active booking system, if the business connected one (the first one, if somehow several). */
export async function bookingSystem(db: Db): Promise<BookingSystem | undefined> {
  const row = await one(db, "select * from channel_connections where kind = any($1) and status = 'active' order by created_at limit 1", [BOOKING_KINDS]);
  return row ? load(row) : undefined;
}

export async function bookingSystemById(db: Db, connId: string): Promise<BookingSystem | undefined> {
  const row = await one(db, "select * from channel_connections where id = $1 and kind = any($2)", [connId, BOOKING_KINDS]);
  return row ? load(row) : undefined;
}

/** A contact's details for making a booking in the business's own system (code only: agents never see these). */
export async function personFor(db: Db, contactId: string): Promise<BookingPerson> {
  const c = await one<{ name: string | null }>(db, "select name from contacts where id = $1", [contactId]);
  const ids = await many<{ kind: string; value: string }>(db, "select kind, value from contact_identities where contact_id = $1", [contactId]);
  return { ...splitName(c?.name), email: ids.find((i) => i.kind === "email")?.value, phone: ids.find((i) => i.kind === "phone")?.value };
}

/** Records a problem on the connection so it shows in Connections and the "needs fixing" list. */
export async function connectionProblem(db: Db, connId: string, message: string) {
  await db.query("update channel_connections set last_error = $2 where id = $1", [connId, message.slice(0, 500)]);
}

/**
 * Connects Cliniko, Halaxy or Calendly. The system checks the details first, so a wrong key fails here, not later.
 * Only one booking system is active at a time: connecting a new one switches off the old one.
 */
export async function connectBookingSystem(
  tenantId: string, kind: BookingKind, creds: BookingCreds, opts: Record<string, string | undefined>, actor: string,
): Promise<{ id: string; account: string; types: number }> {
  const cfg = await clients.booking[kind].connect(creds, opts);
  return withTenant(tenantId, async (db) => {
    await db.query("update channel_connections set status = 'disconnected' where kind = any($1) and status = 'active' and not (kind = $2 and external_id = $3)",
      [BOOKING_KINDS, kind, cfg.externalId]);
    const row = await one<{ id: string }>(db,
      `insert into channel_connections (tenant_id, kind, external_id, label, secret_ciphertext, config)
       values (app_current_tenant(), $1, $2, $3, $4, $5)
       on conflict (kind, external_id) do update set label = excluded.label, secret_ciphertext = excluded.secret_ciphertext, config = excluded.config,
         status = 'active', last_error = null
       returning id`,
      [kind, cfg.externalId, cfg.account, encryptJson(creds), cfg]);
    await audit(db, { tenantId, actor, action: "booking_system.connected", entity: "connection", entityId: row!.id, detail: { kind, types: cfg.types.length } });
    return { id: row!.id, account: cfg.account, types: cfg.types.length };
  });
}
