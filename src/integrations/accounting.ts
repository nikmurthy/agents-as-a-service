import { env } from "../env.js";
import { BookingSystemError, USER_AGENT } from "./booking.js";

// Accounting systems for "Your team"'s bookkeeper: overdue invoices (for payment reminders) and money in and owed
// (for the weekly summary). Read-only. Each needs a free developer app (client id and secret) registered with the
// provider, and the owner signs in once through our connect link.
//  - Xero: apps created from 2 March 2026 must use granular scopes (accounting.invoices.read etc.).
//  - FreeAgent: one company per sign-in.
//  - QuickBooks Online: the callback names the company (realmId).

export type AccountingKind = "xero" | "freeagent" | "quickbooks";
export const ACCOUNTING_KINDS: AccountingKind[] = ["xero", "freeagent", "quickbooks"];
export const ACCOUNTING_NAMES: Record<AccountingKind, string> = { xero: "Xero", freeagent: "FreeAgent", quickbooks: "QuickBooks" };

export interface AccountingTokens { access_token: string; refresh_token: string; expires_at: number; org?: string }
export interface OverdueInvoice { id: string; number: string; customer: string; email: string | null; amountDue: number; currency: string; dueDate: string }
export interface MoneySummary { outstanding: number; overdue: number; paidIn: number | null; currency: string }

export interface AccountingClient {
  authUrl(state: string, redirectUri: string): string;
  exchangeCode(code: string, redirectUri: string, extra?: { realmId?: string }): Promise<AccountingTokens>;
  refresh(t: AccountingTokens): Promise<AccountingTokens>;
  account(t: AccountingTokens): Promise<{ id: string; name: string }>;
  overdueInvoices(t: AccountingTokens, today: string): Promise<OverdueInvoice[]>;
  summary(t: AccountingTokens, today: string, since: string): Promise<MoneySummary>;
}

const fail = (who: string, status: number) => new BookingSystemError(status === 401 || status === 403
  ? `${who} didn't accept the sign-in. Connect ${who} again.` : `${who} said ${status}. Try again later.`);

async function tokenCall(who: string, url: string, id: string, secret: string, body: Record<string, string>): Promise<{ access_token: string; refresh_token: string; expires_in: number }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "User-Agent": USER_AGENT },
    body: new URLSearchParams(body),
  });
  if (!res.ok) throw new BookingSystemError(`${who} sign-in failed (${res.status}). Connect ${who} again.`);
  return res.json() as any;
}
const expiry = (r: { expires_in?: number }) => Date.now() + Math.max(60, (r.expires_in ?? 1800) - 120) * 1000;

async function getJson(who: string, url: string, headers: Record<string, string>) {
  const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": USER_AGENT, ...headers } });
  if (!res.ok) throw fail(who, res.status);
  return res.json() as any;
}
const round = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------- Xero
const XERO_SCOPES = "openid profile email offline_access accounting.invoices.read accounting.contacts.read";
/** Xero dates come as "/Date(1700000000000+0000)/" or ISO strings. */
const xeroDate = (d: string | undefined) => {
  const m = /\/Date\((\d+)/.exec(d ?? "");
  return m ? new Date(Number(m[1])).toISOString().slice(0, 10) : String(d ?? "").slice(0, 10);
};
const xeroDateTime = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return `DateTime(${y},${m},${d})`; };

export const xero: AccountingClient = {
  authUrl: (state, redirectUri) => "https://login.xero.com/identity/connect/authorize?" +
    new URLSearchParams({ response_type: "code", client_id: env.xeroClientId, redirect_uri: redirectUri, scope: XERO_SCOPES, state }),
  async exchangeCode(code, redirectUri) {
    const r = await tokenCall("Xero", "https://identity.xero.com/connect/token", env.xeroClientId, env.xeroClientSecret, { grant_type: "authorization_code", code, redirect_uri: redirectUri });
    const conns = await getJson("Xero", "https://api.xero.com/connections", { Authorization: `Bearer ${r.access_token}` });
    const org = conns.find((c: any) => c.tenantType === "ORGANISATION") ?? conns[0];
    if (!org) throw new BookingSystemError("That Xero sign-in has no organisation. Pick one when you connect.");
    return { access_token: r.access_token, refresh_token: r.refresh_token, expires_at: expiry(r), org: org.tenantId };
  },
  async refresh(t) {
    const r = await tokenCall("Xero", "https://identity.xero.com/connect/token", env.xeroClientId, env.xeroClientSecret, { grant_type: "refresh_token", refresh_token: t.refresh_token });
    return { ...t, access_token: r.access_token, refresh_token: r.refresh_token ?? t.refresh_token, expires_at: expiry(r) };
  },
  async account(t) {
    const conns = await getJson("Xero", "https://api.xero.com/connections", { Authorization: `Bearer ${t.access_token}` });
    const org = conns.find((c: any) => c.tenantId === t.org) ?? conns[0];
    return { id: String(org.tenantId), name: String(org.tenantName ?? "Xero") };
  },
  async overdueInvoices(t, today) {
    const h = { Authorization: `Bearer ${t.access_token}`, "xero-tenant-id": t.org ?? "" };
    const where = `Type=="ACCREC" AND AmountDue>0 AND DueDate<${xeroDateTime(today)}`;
    const r = await getJson("Xero", `https://api.xero.com/api.xro/2.0/Invoices?Statuses=AUTHORISED&where=${encodeURIComponent(where)}&page=1`, h);
    const invs: any[] = r.Invoices ?? [];
    const ids = [...new Set(invs.map((i) => i.Contact?.ContactID).filter(Boolean))];
    const emails = new Map<string, string>();
    if (ids.length) {
      const c = await getJson("Xero", `https://api.xero.com/api.xro/2.0/Contacts?IDs=${ids.join(",")}`, h);
      for (const x of c.Contacts ?? []) if (x.EmailAddress) emails.set(x.ContactID, x.EmailAddress);
    }
    return invs.map((i) => ({ id: String(i.InvoiceID), number: String(i.InvoiceNumber ?? ""), customer: String(i.Contact?.Name ?? ""), email: emails.get(i.Contact?.ContactID) ?? null,
      amountDue: round(Number(i.AmountDue ?? 0)), currency: String(i.CurrencyCode ?? "GBP"), dueDate: xeroDate(i.DueDateString ?? i.DueDate) }));
  },
  async summary(t, today, since) {
    const h = { Authorization: `Bearer ${t.access_token}`, "xero-tenant-id": t.org ?? "" };
    const open = await getJson("Xero", `https://api.xero.com/api.xro/2.0/Invoices?Statuses=AUTHORISED&where=${encodeURIComponent('Type=="ACCREC"')}&page=1`, h);
    const paid = await getJson("Xero", `https://api.xero.com/api.xro/2.0/Invoices?Statuses=PAID&where=${encodeURIComponent(`Type=="ACCREC" AND FullyPaidOnDate>=${xeroDateTime(since)}`)}&page=1`, h);
    const o: any[] = open.Invoices ?? [];
    return {
      outstanding: round(o.reduce((s, i) => s + Number(i.AmountDue ?? 0), 0)),
      overdue: round(o.filter((i) => xeroDate(i.DueDateString ?? i.DueDate) < today).reduce((s, i) => s + Number(i.AmountDue ?? 0), 0)),
      paidIn: round((paid.Invoices ?? []).reduce((s: number, i: any) => s + Number(i.AmountPaid ?? i.Total ?? 0), 0)),
      currency: String(o[0]?.CurrencyCode ?? "GBP"),
    };
  },
};

// ---------------------------------------------------------------- FreeAgent
const FA = "https://api.freeagent.com/v2";
export const freeagent: AccountingClient = {
  authUrl: (state, redirectUri) => `${FA}/approve_app?` + new URLSearchParams({ client_id: env.freeagentClientId, response_type: "code", redirect_uri: redirectUri, state }),
  async exchangeCode(code, redirectUri) {
    const r = await tokenCall("FreeAgent", `${FA}/token_endpoint`, env.freeagentClientId, env.freeagentClientSecret, { grant_type: "authorization_code", code, redirect_uri: redirectUri });
    return { access_token: r.access_token, refresh_token: r.refresh_token, expires_at: expiry(r) };
  },
  async refresh(t) {
    const r = await tokenCall("FreeAgent", `${FA}/token_endpoint`, env.freeagentClientId, env.freeagentClientSecret, { grant_type: "refresh_token", refresh_token: t.refresh_token });
    return { ...t, access_token: r.access_token, refresh_token: r.refresh_token ?? t.refresh_token, expires_at: expiry(r) };
  },
  async account(t) {
    const r = await getJson("FreeAgent", `${FA}/company`, { Authorization: `Bearer ${t.access_token}` });
    return { id: String(r.company?.url ?? r.company?.subdomain ?? "freeagent"), name: String(r.company?.name ?? "FreeAgent") };
  },
  async overdueInvoices(t) {
    const h = { Authorization: `Bearer ${t.access_token}` };
    const r = await getJson("FreeAgent", `${FA}/invoices?view=overdue&per_page=100`, h);
    const out: OverdueInvoice[] = [];
    const contacts = new Map<string, any>();
    for (const i of r.invoices ?? []) {
      if (i.contact && !contacts.has(i.contact)) contacts.set(i.contact, (await getJson("FreeAgent", i.contact, h)).contact);
      const c = contacts.get(i.contact) ?? {};
      out.push({ id: String(i.url), number: String(i.reference ?? ""), customer: String(c.organisation_name || [c.first_name, c.last_name].filter(Boolean).join(" ") || ""),
        email: c.email ?? null, amountDue: round(Number(i.due_value ?? i.total_value ?? 0)), currency: String(i.currency ?? "GBP"), dueDate: String(i.due_on ?? "").slice(0, 10) });
    }
    return out;
  },
  async summary(t, today) {
    const h = { Authorization: `Bearer ${t.access_token}` };
    const open = await getJson("FreeAgent", `${FA}/invoices?view=open_or_overdue&per_page=100`, h);
    const o: any[] = open.invoices ?? [];
    return {
      outstanding: round(o.reduce((s, i) => s + Number(i.due_value ?? 0), 0)),
      overdue: round(o.filter((i) => String(i.due_on ?? "") < today).reduce((s, i) => s + Number(i.due_value ?? 0), 0)),
      paidIn: null, currency: String(o[0]?.currency ?? "GBP"),
    };
  },
};

// ---------------------------------------------------------------- QuickBooks Online
const QB = "https://quickbooks.api.intuit.com/v3/company";
const qbQuery = async (t: AccountingTokens, q: string) =>
  getJson("QuickBooks", `${QB}/${t.org}/query?minorversion=75&query=${encodeURIComponent(q)}`, { Authorization: `Bearer ${t.access_token}` });
export const quickbooks: AccountingClient = {
  authUrl: (state, redirectUri) => "https://appcenter.intuit.com/connect/oauth2?" +
    new URLSearchParams({ client_id: env.quickbooksClientId, response_type: "code", scope: "com.intuit.quickbooks.accounting", redirect_uri: redirectUri, state }),
  async exchangeCode(code, redirectUri, extra) {
    if (!extra?.realmId) throw new BookingSystemError("QuickBooks didn't say which company to connect. Try again.");
    const r = await tokenCall("QuickBooks", "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer", env.quickbooksClientId, env.quickbooksClientSecret, { grant_type: "authorization_code", code, redirect_uri: redirectUri });
    return { access_token: r.access_token, refresh_token: r.refresh_token, expires_at: expiry(r), org: extra.realmId };
  },
  async refresh(t) {
    const r = await tokenCall("QuickBooks", "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer", env.quickbooksClientId, env.quickbooksClientSecret, { grant_type: "refresh_token", refresh_token: t.refresh_token });
    return { ...t, access_token: r.access_token, refresh_token: r.refresh_token ?? t.refresh_token, expires_at: expiry(r) };
  },
  async account(t) {
    const r = await getJson("QuickBooks", `${QB}/${t.org}/companyinfo/${t.org}?minorversion=75`, { Authorization: `Bearer ${t.access_token}` });
    return { id: String(t.org), name: String(r.CompanyInfo?.CompanyName ?? "QuickBooks") };
  },
  async overdueInvoices(t, today) {
    const r = await qbQuery(t, `select * from Invoice where Balance > '0' and DueDate < '${today}' MAXRESULTS 100`);
    return (r.QueryResponse?.Invoice ?? []).map((i: any) => ({ id: String(i.Id), number: String(i.DocNumber ?? ""), customer: String(i.CustomerRef?.name ?? ""),
      email: i.BillEmail?.Address ?? null, amountDue: round(Number(i.Balance ?? 0)), currency: String(i.CurrencyRef?.value ?? "GBP"), dueDate: String(i.DueDate ?? "").slice(0, 10) }));
  },
  async summary(t, today, since) {
    const open = await qbQuery(t, "select * from Invoice where Balance > '0' MAXRESULTS 500");
    const paid = await qbQuery(t, `select * from Payment where TxnDate >= '${since}' MAXRESULTS 500`);
    const o: any[] = open.QueryResponse?.Invoice ?? [];
    return {
      outstanding: round(o.reduce((s, i) => s + Number(i.Balance ?? 0), 0)),
      overdue: round(o.filter((i) => String(i.DueDate ?? "") < today).reduce((s, i) => s + Number(i.Balance ?? 0), 0)),
      paidIn: round((paid.QueryResponse?.Payment ?? []).reduce((s: number, p: any) => s + Number(p.TotalAmt ?? 0), 0)),
      currency: String(o[0]?.CurrencyRef?.value ?? "GBP"),
    };
  },
};
