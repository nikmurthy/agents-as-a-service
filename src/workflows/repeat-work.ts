import type { Db } from "../db.js";
import { many, one } from "../db.js";
import type { Tenant } from "../types.js";
import { audit } from "../audit.js";
import { approveOrAsk, type NextStep } from "../automation.js";
import { chooseRoute } from "./answer-enquiry.js";

/**
 * "Your team" salesperson jobs that write to customers: rebooking reminders and win-back check-ins.
 * Fixed, polite wording (no model), one per customer, and they go through the usual approval: they wait in the
 * Inbox for the owner's OK unless the owner has chosen to send that kind automatically (Flows → automation).
 * Never to anyone who opted out or whose details were erased, and not while the business is in watch mode.
 */

const sign = (t: Tenant) => {
  const s = t.settings.signOff?.trim();
  return s && !s.includes("[") ? s : t.name;
};
const first = (name: string | null) => (name ?? "").trim().split(/\s+/)[0];

export function rebookWording(t: Tenant, name: string | null, service: string | null, months: number) {
  const when = months >= 12 ? "about a year" : months === 1 ? "about a month" : `about ${months} months`;
  return `Hi${first(name) ? " " + first(name) : ""}, it's been ${when} since your ${service ? service.toLowerCase() : "last appointment"} with us. ` +
    `Would you like to book the next one? Just reply with a day or two that suit and I'll sort it.\n\n${sign(t)}`;
}

export function winbackWording(t: Tenant, name: string | null) {
  return `Hi${first(name) ? " " + first(name) : ""}, it's been a while! Just checking in: if there's anything we can help with, ` +
    `reply to this message and I'll get back to you.\n\n${sign(t)}`;
}

type Made = { made: number; skipped: number; next: (NextStep | undefined)[] };

/** Customers whose last appointment was about `afterWeeks` ago, with nothing booked or asked since. */
export async function draftRebooking(db: Db, tenant: Tenant, afterWeeks: number, now = new Date()): Promise<Made> {
  const due = await many<any>(db,
    `with last as (
       select distinct on (h.contact_id) h.contact_id, h.conversation_id, h.service, h.end_at
       from holds h where h.status = 'confirmed' and h.end_at < $1 order by h.contact_id, h.end_at desc)
     select l.*, ct.name,
       (select value from contact_identities i where i.contact_id = l.contact_id and kind = 'email' limit 1) as email,
       (select value from contact_identities i where i.contact_id = l.contact_id and kind = 'phone' limit 1) as phone,
       (select m.channel from messages m where m.conversation_id = l.conversation_id and m.direction = 'in' order by m.received_at desc limit 1) as channel
     from last l join contacts ct on ct.id = l.contact_id
     where ct.erased_at is null and ct.ignored_at is null
       and l.end_at <= $1::timestamptz - make_interval(weeks => $2) and l.end_at > $1::timestamptz - make_interval(weeks => $2 + 4)
       and (ct.rebook_reminded_at is null or ct.rebook_reminded_at < l.end_at)
       and not exists (select 1 from holds h2 where h2.contact_id = l.contact_id and h2.status in ('held', 'confirmed') and h2.start_at > l.end_at)
       and not exists (select 1 from messages m2 join conversations c2 on c2.id = m2.conversation_id where c2.contact_id = l.contact_id and m2.direction = 'in' and m2.received_at > l.end_at)
     limit 50`, [now, afterWeeks]);
  return draftEach(db, tenant, due, "rebook", "rebooking_reminder", "rebook_reminded_at",
    (c) => rebookWording(tenant, c.name, c.service, Math.max(1, Math.round(afterWeeks / 4.345))), now);
}

/** Customers not heard from in about `afterMonths` months (no message, no booking). */
export async function draftWinback(db: Db, tenant: Tenant, afterMonths: number, now = new Date()): Promise<Made> {
  const due = await many<any>(db,
    `with last as (
       select c.contact_id, (array_agg(c.id order by c.created_at desc))[1] as conversation_id,
              greatest(max(c.last_inbound_at), max(c.created_at),
                (select max(h.end_at) from holds h where h.contact_id = c.contact_id and h.status = 'confirmed')) as last_at
       from conversations c group by c.contact_id)
     select l.*, ct.name,
       (select value from contact_identities i where i.contact_id = l.contact_id and kind = 'email' limit 1) as email,
       (select value from contact_identities i where i.contact_id = l.contact_id and kind = 'phone' limit 1) as phone,
       (select m.channel from messages m where m.conversation_id = l.conversation_id and m.direction = 'in' order by m.received_at desc limit 1) as channel
     from last l join contacts ct on ct.id = l.contact_id
     where ct.erased_at is null and ct.ignored_at is null
       and l.last_at <= $1::timestamptz - make_interval(months => $2) and l.last_at > $1::timestamptz - make_interval(months => $2 + 3)
       and (ct.winback_at is null or ct.winback_at < $1::timestamptz - interval '12 months')
       -- only people who were customers: they booked, or were quoted
       and (exists (select 1 from holds h where h.contact_id = l.contact_id and h.status = 'confirmed')
            or exists (select 1 from conversations c3 where c3.contact_id = l.contact_id and c3.quoted_at is not null))
     limit 50`, [now, afterMonths]);
  return draftEach(db, tenant, due, "winback", "win_back", "winback_at", (c) => winbackWording(tenant, c.name), now);
}

async function draftEach(db: Db, tenant: Tenant, due: any[], kind: string, category: string, mark: "rebook_reminded_at" | "winback_at",
  wording: (c: any) => string, now: Date): Promise<Made> {
  const out: Made = { made: 0, skipped: 0, next: [] };
  for (const c of due) {
    await db.query(`update contacts set ${mark} = $2 where id = $1`, [c.contact_id, now]);
    const suppressed = await one(db, "select 1 from suppression where value = any($1)", [[c.email, c.phone].filter(Boolean)]);
    const busy = await one(db, "select 1 from drafts where conversation_id = $1 and status = 'pending_approval'", [c.conversation_id]);
    if (suppressed || busy || (!c.email && !c.phone)) { out.skipped++; continue; }
    const route = await chooseRoute(db, tenant, c.channel ?? "email", { email: c.email, phone: c.phone }, { whatsappOpen: false });
    const body = wording(c);
    const d = await one<{ id: string }>(db,
      `insert into drafts (tenant_id, conversation_id, kind, category, reply_route, body, original_body)
       values (app_current_tenant(), $1, $2, $3, $4, $5, $5) returning id`, [c.conversation_id, kind, category, route, body]);
    await audit(db, { tenantId: tenant.id, actor: "system", action: `${kind}.drafted`, entity: "draft", entityId: d!.id, detail: { route } });
    out.next.push(await approveOrAsk(db, tenant, d!.id));
    out.made++;
  }
  return out;
}
