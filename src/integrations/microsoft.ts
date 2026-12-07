import { env } from "../env.js";
import type { CalendarEvent } from "./google.js";

// Microsoft 365 / Outlook (Microsoft Graph): read the inbox, send replies in the same thread, check the calendar
// and hold times in it. One sign-in covers mail and calendar, like Google.
// Needs an app registration in Microsoft Entra (MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET), multi-tenant +
// personal accounts, redirect {PUBLIC_BASE_URL}/oauth/microsoft/callback.

export const MICROSOFT_SCOPES = ["offline_access", "openid", "email", "User.Read", "Mail.Read", "Mail.Send", "Calendars.ReadWrite"];

export interface MicrosoftTokens { access_token: string; refresh_token?: string; expires_at: number }

/** One email from the inbox, as Graph gives it with Prefer: outlook.body-content-type="text". */
export interface GraphMessage {
  id: string; conversationId?: string; internetMessageId?: string; subject?: string;
  from?: { emailAddress?: { name?: string; address?: string } };
  body?: { contentType?: string; content?: string };
  receivedDateTime: string; isDraft?: boolean;
  "@removed"?: unknown;
}

export interface MicrosoftClient {
  authUrl(state: string, redirectUri: string): string;
  exchangeCode(code: string, redirectUri: string): Promise<MicrosoftTokens>;
  refresh(t: MicrosoftTokens): Promise<MicrosoftTokens>;
  me(token: string): Promise<{ email: string }>;
  /** New inbox messages since the last call. With no link, starts from now and returns no messages. */
  inboxDelta(token: string, deltaLink?: string): Promise<{ messages: GraphMessage[]; deltaLink: string }>;
  reply(token: string, messageId: string, body: string): Promise<void>;
  send(token: string, m: { to: string; subject: string; body: string }): Promise<void>;
  busy(token: string, fromIso: string, toIso: string): Promise<{ start: string; end: string }[]>;
  insertEvent(token: string, ev: CalendarEvent): Promise<{ id: string }>;
  patchEvent(token: string, id: string, patch: Partial<CalendarEvent>): Promise<void>;
  deleteEvent(token: string, id: string): Promise<void>;
}

const GRAPH = "https://graph.microsoft.com/v1.0";
const LOGIN = "https://login.microsoftonline.com/common/oauth2/v2.0";

async function call(token: string, url: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(url.startsWith("http") ? url : GRAPH + url, {
    ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  if (res.status === 202 || res.status === 204) return undefined;
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Microsoft ${res.status}: ${json?.error?.message ?? json?.error?.code ?? "unknown error"}`);
  return json;
}

async function tokenRequest(params: Record<string, string>): Promise<MicrosoftTokens> {
  const res = await fetch(`${LOGIN}/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.microsoftClientId, client_secret: env.microsoftClientSecret, scope: MICROSOFT_SCOPES.join(" "), ...params }),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Microsoft sign-in error: ${json.error_description?.split("\r\n")[0] ?? json.error ?? res.status}`);
  return { access_token: json.access_token, refresh_token: json.refresh_token, expires_at: Date.now() + ((Number(json.expires_in) || 3600) - 60) * 1000 };
}

/** Graph wants a wall-clock time and a time zone name; Google-style events already carry both. */
const toGraphEvent = (ev: Partial<CalendarEvent>) => ({
  ...(ev.summary !== undefined ? { subject: ev.summary } : {}),
  ...(ev.description !== undefined ? { body: { contentType: "text", content: ev.description } } : {}),
  ...(ev.start ? { start: { dateTime: ev.start.dateTime, timeZone: ev.start.timeZone } } : {}),
  ...(ev.end ? { end: { dateTime: ev.end.dateTime, timeZone: ev.end.timeZone } } : {}),
  ...(ev.status ? { showAs: ev.status === "tentative" ? "tentative" : "busy" } : {}),
});

export const microsoftGraph: MicrosoftClient = {
  authUrl: (state, redirectUri) => `${LOGIN}/authorize?` + new URLSearchParams({
    client_id: env.microsoftClientId, response_type: "code", redirect_uri: redirectUri, response_mode: "query",
    scope: MICROSOFT_SCOPES.join(" "), prompt: "select_account", state,
  }),
  exchangeCode: (code, redirectUri) => tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri }),
  async refresh(t) {
    if (!t.refresh_token) throw new Error("No refresh token: the business needs to reconnect Outlook");
    const next = await tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh_token });
    return { ...next, refresh_token: next.refresh_token ?? t.refresh_token };
  },
  async me(token) {
    const r = await call(token, "/me?$select=mail,userPrincipalName");
    return { email: String(r.mail ?? r.userPrincipalName).toLowerCase() };
  },
  async inboxDelta(token, deltaLink) {
    const headers = { Prefer: 'outlook.body-content-type="text", odata.maxpagesize=50' };
    const select = "$select=id,conversationId,internetMessageId,subject,from,body,receivedDateTime,isDraft";
    // First run: only from now on, so we never import the whole inbox.
    let url = deltaLink ?? `/me/mailFolders/inbox/messages/delta?${select}&$filter=receivedDateTime+ge+${new Date().toISOString()}`;
    const messages: GraphMessage[] = [];
    for (let page = 0; page < 20; page++) {
      const r = await call(token, url, { headers });
      if (deltaLink) messages.push(...(r.value ?? []).filter((m: GraphMessage) => !m["@removed"] && !m.isDraft));
      if (r["@odata.deltaLink"]) return { messages, deltaLink: r["@odata.deltaLink"] };
      url = r["@odata.nextLink"];
      if (!url) break;
    }
    return { messages, deltaLink: deltaLink ?? url };
  },
  async reply(token, messageId, body) {
    await call(token, `/me/messages/${encodeURIComponent(messageId)}/reply`, { method: "POST", body: JSON.stringify({ comment: body }) });
  },
  async send(token, m) {
    await call(token, "/me/sendMail", { method: "POST", body: JSON.stringify({
      message: { subject: m.subject, body: { contentType: "Text", content: m.body }, toRecipients: [{ emailAddress: { address: m.to } }] }, saveToSentItems: true,
    }) });
  },
  async busy(token, fromIso, toIso) {
    const out: { start: string; end: string }[] = [];
    let url: string | undefined = `/me/calendarView?startDateTime=${fromIso}&endDateTime=${toIso}&$select=start,end,showAs,isCancelled&$top=200`;
    while (url) {
      const r: any = await call(token, url, { headers: { Prefer: 'outlook.timezone="UTC"' } });
      for (const e of r.value ?? []) {
        if (e.isCancelled || e.showAs === "free" || e.showAs === "workingElsewhere") continue;
        out.push({ start: new Date(e.start.dateTime + "Z").toISOString(), end: new Date(e.end.dateTime + "Z").toISOString() });
      }
      url = r["@odata.nextLink"];
    }
    return out;
  },
  async insertEvent(token, ev) {
    const r = await call(token, "/me/events", { method: "POST", body: JSON.stringify(toGraphEvent(ev)) });
    return { id: String(r.id) };
  },
  async patchEvent(token, id, patch) {
    await call(token, `/me/events/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(toGraphEvent(patch)) });
  },
  async deleteEvent(token, id) {
    await call(token, `/me/events/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
};
