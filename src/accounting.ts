import type { Db } from "./db.js";
import { many, one, withTenant } from "./db.js";
import { env } from "./env.js";
import { sign } from "./crypto.js";
import { decryptJson, encryptJson } from "./crypto.js";
import { audit } from "./audit.js";
import { clients } from "./integrations/index.js";
import { ACCOUNTING_KINDS, ACCOUNTING_NAMES, type AccountingKind, type AccountingTokens, type OverdueInvoice } from "./integrations/accounting.js";
import type { Tenant } from "./types.js";
import { approveOrAsk, type NextStep } from "./automation.js";
import { chooseRoute } from "./workflows/answer-enquiry.js";
import type { Connection } from "./connections.js";

// The bookkeeper's connections: Xero, FreeAgent or QuickBooks, read-only. Tokens are stored encrypted on the
// connection and refreshed when they expire. Payment reminders are drafts like any reply: they wait for the
// owner's OK unless the owner chose to send them automatically.

export const isAccountingKind = (k: string): k is AccountingKind => (ACCOUNTING_KINDS as string[]).includes(k);
export const accountingConnectLink = (tenantId: string, kind: AccountingKind) =>
  `${env.publicBaseUrl}/connect/${kind}?s=${encodeURIComponent(sign({ t: tenantId, exp: Math.floor(Date.now() / 1000) + 7 * 86400 }))}`;
export const accountingRedirectUri = (kind: AccountingKind) => `${env.publicBaseUrl}/oauth/${kind}/callback`;

/** Saves the owner's sign-in from the OAuth callback. One accounting system per business at a time. */
export async function connectAccounting(tenantId: string, kind: AccountingKind, tokens: AccountingTokens, actor: string): Promise<string> {
  const acct = await clients.accounting[kind].account(tokens);
  await withTenant(tenantId, async (db) => {
    const row = await one<{ id: string }>(db,
      `insert into channel_connections (tenant_id, kind, external_id, label, secret_ciphertext, config)
       values (app_current_tenant(), $1, $2, $3, $4, '{}')
       on conflict (kind, external_id) do update set label = excluded.label, secret_ciphertext = excluded.secret_ciphertext, status = 'active', last_error = null
       returning id`, [kind, `${tenantId}:${acct.id}`, acct.name, encryptJson(tokens)]);
    await audit(db, { tenantId, actor, action: "accounting.connected", entity: "connection", entityId: row!.id, detail: { kind } });
  });
  return acct.name;
}

export async function accountingConnection(db: Db): Promise<(Connection & { kind: AccountingKind }) | undefined> {
  return one<any>(db, "select * from channel_connections where kind = any($1) and status = 'active' order by created_at limit 1", [ACCOUNTING_KINDS]);
}

/** Valid tokens for the connection, refreshed and re-saved when needed. */
export async function accountingTokens(db: Db, conn: Connection & { kind: AccountingKind }): Promise<AccountingTokens> {
  let t = decryptJson<AccountingTokens>(conn.secret_ciphertext!);
  if (t.expires_at < Date.now() + 30_000) {
    try {
      t = await clients.accounting[conn.kind].refresh(t);
    } catch (e: any) {
      await db.query("update channel_connections set status = 'error', last_error = $2 where id = $1", [conn.id, String(e.message).slice(0, 300)]);
      throw e;
    }
    await db.query("update channel_connections set secret_ciphertext = $2 where id = $1", [conn.id, encryptJson(t)]);
  }
  return t;
}

const STAGES = [30, 14, 7] as const;
const money = (n: number, cur: string) => (cur === "GBP" ? `£${n.toFixed(2)}` : `${n.toFixed(2)} ${cur}`);
const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long" });

export function reminderWording(t: Tenant, inv: OverdueInvoice, stage: number): string {
  const firstName = inv.customer.trim().split(/\s+/)[0];
  const sign = t.settings.signOff?.trim() && !t.settings.signOff.includes("[") ? t.settings.signOff.trim() : t.name;
  const ref = inv.number ? `invoice ${inv.number}` : "our invoice";
  const lead = stage >= 30 ? `I'm following up again on ${ref} for ${money(inv.amountDue, inv.currency)}, which was due on ${longDate(inv.dueDate)}.`
    : `Just a friendly reminder that ${ref} for ${money(inv.amountDue, inv.currency)} was due on ${longDate(inv.dueDate)}.`;
  return `Hi${firstName ? " " + firstName : ""},\n\n${lead} If you've already paid, thank you, and please ignore this. ` +
    `If there's a problem with it, just reply and let me know.\n\n${sign}`;
}

/**
 * Overdue invoices get one reminder at 7, 14 and 30 days overdue (the latest stage reached, once each).
 * Each becomes a draft on that customer's conversation (found by email, or started for them).
 */
export async function draftInvoiceReminders(db: Db, tenant: Tenant, today: string): Promise<{ made: number; skipped: number; next: (NextStep | undefined)[]; system: string } | undefined> {
  const conn = await accountingConnection(db);
  if (!conn) return undefined;
  const t = await accountingTokens(db, conn);
  const invoices = await clients.accounting[conn.kind].overdueInvoices(t, today);
  const out = { made: 0, skipped: 0, next: [] as (NextStep | undefined)[], system: ACCOUNTING_NAMES[conn.kind] };
  for (const inv of invoices.slice(0, 50)) {
    const days = Math.floor((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${inv.dueDate}T12:00:00Z`)) / 86_400_000);
    const stage = STAGES.find((s) => days >= s);
    if (!stage) continue;
    const done = await one(db, "select 1 from invoice_reminders where connection_id = $1 and invoice_ref = $2 and stage >= $3", [conn.id, inv.id, stage]);
    if (done) continue;
    const email = inv.email?.trim().toLowerCase();
    const suppressed = email && await one(db, "select 1 from suppression where value = $1", [email]);
    if (!email || suppressed) {
      await db.query("insert into invoice_reminders (tenant_id, connection_id, invoice_ref, stage) values (app_current_tenant(), $1, $2, $3) on conflict do nothing", [conn.id, inv.id, stage]);
      out.skipped++; continue;
    }
    const conv = await conversationFor(db, inv.customer, email);
    const busy = await one(db, "select 1 from drafts where conversation_id = $1 and status = 'pending_approval' and kind = 'invoice'", [conv]);
    if (busy) continue;
    const route = await chooseRoute(db, tenant, "email", { email }, { whatsappOpen: false });
    const body = reminderWording(tenant, inv, stage);
    const d = await one<{ id: string }>(db,
      `insert into drafts (tenant_id, conversation_id, kind, category, reply_route, body, original_body)
       values (app_current_tenant(), $1, 'invoice', 'invoice_reminder', $2, $3, $3) returning id`, [conv, route, body]);
    await db.query("insert into invoice_reminders (tenant_id, connection_id, invoice_ref, stage, draft_id) values (app_current_tenant(), $1, $2, $3, $4) on conflict do nothing",
      [conn.id, inv.id, stage, d!.id]);
    await audit(db, { tenantId: tenant.id, actor: "system", action: "invoice.drafted", entity: "draft", entityId: d!.id, detail: { route, stage } });
    out.next.push(await approveOrAsk(db, tenant, d!.id));
    out.made++;
  }
  return out;
}

/** The customer's conversation: their most recent one if we know their email, otherwise a new contact. */
async function conversationFor(db: Db, name: string, email: string): Promise<string> {
  const known = await one<{ id: string }>(db,
    `select c.id from conversations c join contact_identities i on i.contact_id = c.contact_id
     join contacts ct on ct.id = c.contact_id where i.kind = 'email' and lower(i.value) = $1 and ct.erased_at is null
     order by c.created_at desc limit 1`, [email]);
  if (known) return known.id;
  const ct = await one<{ id: string }>(db, "insert into contacts (tenant_id, name) values (app_current_tenant(), $1) returning id", [name || null]);
  await db.query("insert into contact_identities (tenant_id, contact_id, kind, value) values (app_current_tenant(), $1, 'email', $2) on conflict do nothing", [ct!.id, email]);
  const v = await one<{ id: string }>(db, "insert into conversations (tenant_id, contact_id) values (app_current_tenant(), $1) returning id", [ct!.id]);
  return v!.id;
}

/** The week in money: owed, overdue, paid in, plus quotes sent that haven't turned into work yet. */
export async function moneySummary(db: Db, today: string) {
  const conn = await accountingConnection(db);
  if (!conn) return undefined;
  const t = await accountingTokens(db, conn);
  const since = new Date(Date.parse(`${today}T12:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
  const s = await clients.accounting[conn.kind].summary(t, today, since);
  const quotes = await one<{ open: number; quiet: number }>(db,
    `select count(*) filter (where quoted_at > now() - interval '30 days')::int as open,
            count(*) filter (where quoted_at > now() - interval '30 days' and coalesce(last_inbound_at, quoted_at) <= quoted_at)::int as quiet
     from conversations c where quoted_at is not null and not exists (select 1 from holds h where h.conversation_id = c.id and h.status = 'confirmed' and h.created_at > c.quoted_at)`);
  const reminders = await many<{ n: number }>(db, "select count(*)::int as n from invoice_reminders where created_at > now() - interval '7 days' and draft_id is not null");
  return { system: ACCOUNTING_NAMES[conn.kind], ...s, quotesLast30Days: quotes?.open ?? 0, quotesNotHeardBack: quotes?.quiet ?? 0, remindersThisWeek: reminders[0]?.n ?? 0 };
}
