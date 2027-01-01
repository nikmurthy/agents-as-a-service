// Recording fakes for Google and WhatsApp, so the whole platform can be tested against a real database.
import type { GoogleClient, CalendarEvent, GoogleTokens } from "../src/integrations/google.js";
import type { WhatsAppClient } from "../src/integrations/whatsapp.js";
import { localToUtc } from "../src/time.js";

export function fakeGoogle() {
  let n = 0;
  let historyId = 100;
  const events = new Map<string, CalendarEvent & { calendarId: string; deleted?: boolean }>();
  const inbox: { id: string; historyId: number; msg: any }[] = [];
  const sent: { raw: string; threadId?: string }[] = [];
  const client: GoogleClient = {
    checkClient: async () => ({ ok: true, detail: "Google accepted the client ID and secret." }),
    authUrl: (state, redirect) => `https://accounts.google.example/auth?state=${encodeURIComponent(state)}&redirect_uri=${encodeURIComponent(redirect)}`,
    exchangeCode: async () => ({ access_token: "access-1", refresh_token: "refresh-1", expires_at: Date.now() + 3600_000 }),
    refresh: async (t: GoogleTokens) => ({ ...t, access_token: `access-${++n}`, expires_at: Date.now() + 3600_000 }),
    gmailProfile: async () => ({ emailAddress: "owner@business.example", historyId: String(historyId) }),
    gmailNewMessageIds: async (_t, start) => ({ ids: inbox.filter((m) => m.historyId > Number(start)).map((m) => m.id), historyId: String(historyId) }),
    gmailGet: async (_t, id) => inbox.find((m) => m.id === id)!.msg,
    gmailSend: async (_t, raw, threadId) => { sent.push({ raw, threadId }); return { id: `sent-${sent.length}` }; },
    freeBusy: async (_t, calendarId, from, to) =>
      [...events.values()].filter((e) => !e.deleted && e.calendarId === calendarId)
        .map((e) => ({ start: localToUtc(e.start.dateTime.slice(0, 16), e.start.timeZone).toISOString(), end: localToUtc(e.end.dateTime.slice(0, 16), e.end.timeZone).toISOString() }))
        .filter((b) => b.end > from && b.start < to),
    insertEvent: async (_t, calendarId, ev) => { const id = `ev-${++n}`; events.set(id, { ...ev, calendarId }); return { id }; },
    patchEvent: async (_t, _c, id, patch) => { Object.assign(events.get(id)!, patch); },
    deleteEvent: async (_t, _c, id) => { const e = events.get(id); if (e) e.deleted = true; },
  };
  return {
    client, events, sent,
    addEmail(msg: any) { historyId += 1; inbox.push({ id: msg.id, historyId, msg }); },
    liveEvents: () => [...events.entries()].filter(([, e]) => !e.deleted),
  };
}

export function fakeWhatsApp() {
  const sent: { kind: "text" | "buttons" | "template"; from: string; to: string; text: string; buttons?: string[] }[] = [];
  let n = 0;
  const client: WhatsAppClient = {
    inspectToken: async (token) => token.startsWith("temp-") ? { known: true, valid: true, expiresAt: new Date(Date.now() + 20 * 3600_000) } : token.startsWith("broken-") ? { known: false, valid: true, expiresAt: null } : { known: true, valid: true, expiresAt: null },
    checkSender: async (from) => ({ ok: true, detail: `Sending as Test (${from.phoneNumberId}).` }),
    sendText: async (from, to, text) => { sent.push({ kind: "text", from: from.phoneNumberId, to, text }); return { id: `wamid.${++n}` }; },
    sendButtons: async (from, to, body, buttons) => { sent.push({ kind: "buttons", from: from.phoneNumberId, to, text: body, buttons: buttons.map((b) => b.id) }); return { id: `wamid.${++n}` }; },
    sendTemplate: async (from, to, _name, _lang, params, payloads) => { sent.push({ kind: "template", from: from.phoneNumberId, to, text: params.join(" | "), buttons: payloads }); return { id: `wamid.${++n}` }; },
    exchangeSignupCode: async (code) => { signup.push(`exchange:${code}`); return { accessToken: `biz-token-${code}` }; },
    subscribeApp: async (wabaId, token) => {
      if (wabaId.startsWith("999")) throw new Error("Meta 400: Unsupported post request");
      signup.push(`subscribe:${wabaId}:${token}`);
    },
    accountNumbers: async () => ["BIZ_APP_NUMBER"],
    accountsForToken: async (token) => token.includes("NOWABA-NONE") ? [] : token.includes("NOWABA-TWO") ? ["WABA-A", "WABA-B"] : ["WABA-FOUND"],
    numberInfo: async (from) => {
      if (from.phoneNumberId.startsWith("999")) throw new Error("Meta 400: Unsupported get request");
      return ({ displayPhone: "+44 7700 900777", verifiedName: "Sole Trader", onBusinessApp: !from.phoneNumberId.endsWith("NOT_ON_APP") });
    },
    requestContactSync: async (from) => { signup.push(`sync:${from.phoneNumberId}`); return { requestId: "req-1" }; },
    registerNumber: async (from, pin) => {
      if (!/^\d{6}$/.test(pin)) throw new Error("Meta 400: PIN must be 6 digits");
      if (from.phoneNumberId.startsWith("REJECTED")) throw new Error("Meta 400: Unsupported post request");
      signup.push(`register:${from.phoneNumberId}`);
    },
  };
  const signup: string[] = [];
  return { client, sent, signup, last: (to: string) => [...sent].reverse().find((s) => s.to === to) };
}

// ---- payload builders
export const waWebhook = (phoneNumberId: string, from: string, msg: Record<string, unknown>, name = "Customer") => ({
  object: "whatsapp_business_account",
  entry: [{ id: "WABA", changes: [{ field: "messages", value: {
    messaging_product: "whatsapp", metadata: { display_phone_number: "440000", phone_number_id: phoneNumberId },
    contacts: [{ profile: { name }, wa_id: from.replace("+", "") }],
    messages: [{ from: from.replace("+", ""), id: `wamid.in.${Math.random().toString(36).slice(2)}`, timestamp: String(Math.floor(Date.now() / 1000)), ...msg }],
  } }] }],
});

export const gmailMsg = (o: { id: string; from: string; to: string; subject: string; text?: string; html?: string }) => ({
  id: o.id, threadId: `t-${o.id}`, internalDate: String(Date.now()), labelIds: ["INBOX", "UNREAD"],
  payload: {
    mimeType: o.html ? "text/html" : "text/plain",
    headers: [{ name: "From", value: o.from }, { name: "To", value: o.to }, { name: "Subject", value: o.subject }, { name: "Message-ID", value: `<${o.id}@mail.example>` }],
    body: { data: Buffer.from(o.html ?? o.text ?? "").toString("base64url") },
  },
});

// ---- other platforms
import type { BookingSystemClient, BookingPerson } from "../src/integrations/booking.js";
import { BookingSystemError } from "../src/integrations/booking.js";
import type { JobberClient } from "../src/integrations/jobber.js";
import type { WorkableClient } from "../src/integrations/workable.js";

/** A booking system (Cliniko-like): free on the hour 09:00–16:00 UTC on weekdays, minus what's booked. */
export function fakeBookingSystem(name = "Cliniko") {
  const booked: { id: string; typeId: string; start: string; end: string; person: BookingPerson; cancelled?: boolean }[] = [];
  const calls: string[] = [];
  let n = 0;
  const state = { failNext: false, badKey: "bad-uk2" };
  const client: BookingSystemClient = {
    async connect(creds, opts) {
      calls.push(`connect:${opts.practitionerId ?? ""}`);
      if (creds.apiKey === state.badKey || creds.token === state.badKey) throw new BookingSystemError(`${name} didn't accept the key or token. Check it and connect again.`);
      return { account: `${name} – Dr Jo Smith`, externalId: `acct-${String(creds.apiKey ?? creds.token).slice(-3)}`, businessId: "1", practitionerId: "2",
        types: [{ id: "t60", name: "Initial consultation", durationMinutes: 60 }, { id: "t30", name: "Follow-up", durationMinutes: 30 }] };
    },
    async availableTimes(_c, _cfg, a) {
      calls.push(`times:${a.typeId}`);
      const out: string[] = [];
      for (let d = new Date(a.fromIso.slice(0, 10) + "T00:00:00Z"); d.toISOString() < a.toIso; d = new Date(d.getTime() + 86400_000)) {
        if ([0, 6].includes(d.getUTCDay())) continue;
        for (let h = 9; h <= 16; h++) {
          const s = new Date(d.getTime() + h * 3600_000).toISOString();
          if (s >= a.fromIso && s < a.toIso && !booked.some((b) => !b.cancelled && b.start === s)) out.push(s);
        }
      }
      return out;
    },
    async book(_c, _cfg, a) {
      if (state.failNext) { state.failNext = false; throw new BookingSystemError(`${name} said 409: that time has just been taken.`); }
      const id = `appt-${++n}`;
      booked.push({ id, typeId: a.typeId, start: a.startIso, end: a.endIso, person: a.person });
      return { id };
    },
    async cancel(_c, _cfg, id) { const b = booked.find((x) => x.id === id); if (b) b.cancelled = true; },
  };
  return { client, booked, calls, state };
}

export function fakeJobber() {
  const clientsMade: BookingPerson[] = [];
  const requests: { clientId: string; title: string }[] = [];
  const client: JobberClient = {
    authUrl: (state, redirect) => `https://jobber.example/auth?state=${encodeURIComponent(state)}&redirect_uri=${encodeURIComponent(redirect)}`,
    exchangeCode: async () => ({ access_token: "jb-access", refresh_token: "jb-refresh", expires_at: Date.now() + 3600_000 }),
    refresh: async (t) => ({ ...t, access_token: "jb-access-2", expires_at: Date.now() + 3600_000 }),
    account: async () => ({ id: "JB-ACCOUNT-1", name: "Olu's Plumbing" }),
    createClient: async (_t, p) => { clientsMade.push(p); return { id: `client-${clientsMade.length}` }; },
    createRequest: async (_t, clientId, title) => { requests.push({ clientId, title }); return { id: `req-${requests.length}` }; },
  };
  return { client, clientsMade, requests };
}

export function fakeWorkable() {
  const candidates: { shortcode: string; person: BookingPerson }[] = [];
  const client: WorkableClient = {
    jobs: async (c) => {
      if (c.token === "bad-token-xx") throw new BookingSystemError("Workable didn't accept the key or token. Check it and connect again.");
      return [{ shortcode: "CARE1", title: "Care assistant" }, { shortcode: "NURSE2", title: "Nurse" }];
    },
    addCandidate: async (_c, shortcode, p) => {
      if (!p.email) throw new BookingSystemError("Workable needs an email address for a candidate, and we don't have one for this person.");
      candidates.push({ shortcode, person: p }); return { id: `cand-${candidates.length}` };
    },
  };
  return { client, candidates };
}

// ---- Microsoft 365 / Outlook
import type { MicrosoftClient, GraphMessage } from "../src/integrations/microsoft.js";

export function fakeMicrosoft(account = "owner@outlook-biz.example") {
  let n = 0;
  let cursor = 0;
  const inbox: GraphMessage[] = [];
  const replies: { messageId: string; body: string }[] = [];
  const sent: { to: string; subject: string; body: string }[] = [];
  const events = new Map<string, CalendarEvent & { deleted?: boolean }>();
  const state = { expireDelta: false };
  const client: MicrosoftClient = {
    authUrl: (st, redirect) => `https://login.microsoft.example/authorize?state=${encodeURIComponent(st)}&redirect_uri=${encodeURIComponent(redirect)}`,
    exchangeCode: async () => ({ access_token: "ms-access", refresh_token: "ms-refresh", expires_at: Date.now() + 3600_000 }),
    refresh: async (t) => ({ ...t, access_token: `ms-access-${++n}`, expires_at: Date.now() + 3600_000 }),
    me: async () => ({ email: account }),
    inboxDelta: async (_t, link) => {
      if (link && state.expireDelta) { state.expireDelta = false; throw new Error("Microsoft 410: syncStateNotFound"); }
      if (!link) { cursor = inbox.length; return { messages: [], deltaLink: `delta-${cursor}` }; }
      const from = Number(link.split("-")[1]);
      cursor = inbox.length;
      return { messages: inbox.slice(from), deltaLink: `delta-${cursor}` };
    },
    reply: async (_t, messageId, body) => { replies.push({ messageId, body }); },
    send: async (_t, m) => { sent.push(m); },
    busy: async (_t, from, to) => [...events.values()].filter((e) => !e.deleted)
      .map((e) => ({ start: localToUtc(e.start.dateTime.slice(0, 16), e.start.timeZone).toISOString(), end: localToUtc(e.end.dateTime.slice(0, 16), e.end.timeZone).toISOString() }))
      .filter((b) => b.end > from && b.start < to),
    insertEvent: async (_t, ev) => { const id = `ms-ev-${++n}`; events.set(id, { ...ev }); return { id }; },
    patchEvent: async (_t, id, patch) => { Object.assign(events.get(id)!, patch); },
    deleteEvent: async (_t, id) => { const e = events.get(id); if (e) e.deleted = true; },
  };
  return {
    client, inbox, replies, sent, events, state,
    addEmail(m: Partial<GraphMessage> & { from: string; name?: string; body: string }) {
      const id = `AAMk-${inbox.length + 1}`;
      inbox.push({ id, conversationId: m.conversationId ?? `conv-${id}`, internetMessageId: `<${id}@outlook.example>`, subject: m.subject ?? "Enquiry",
        from: { emailAddress: { address: m.from, name: m.name } }, body: { contentType: "text", content: m.body }, receivedDateTime: new Date().toISOString() });
      return id;
    },
    liveEvents: () => [...events.entries()].filter(([, e]) => !e.deleted),
  };
}

// ---- Facebook Messenger / Instagram
import type { MetaDmClient } from "../src/integrations/meta-dm.js";

export function fakeMetaDm() {
  const sent: { pageId: string; kind: string; to: string; text: string }[] = [];
  const subscribed: string[] = [];
  let n = 0;
  const client: MetaDmClient = {
    pageInfo: async (pageId, token) => {
      if (token === "bad-page-token") throw new Error("Meta 400: Invalid OAuth access token");
      return { id: pageId, name: "Jo's Studio", instagram: pageId === "1110000000" ? undefined : { id: `ig-${pageId}`, username: "jostudio" } };
    },
    subscribe: async (pageId) => { subscribed.push(pageId); },
    profileName: async (_f, kind, userId) => userId.endsWith("0") ? undefined : kind === "facebook" ? "Kit Brown" : "kit.makes",
    send: async (from, kind, to, text) => { sent.push({ pageId: from.pageId, kind, to, text }); return { id: `m_${++n}` }; },
  };
  return { client, sent, subscribed };
}

/** A Messenger ("page") or Instagram webhook with one message from a person. */
export function dmWebhook(object: "page" | "instagram", accountId: string, senderId: string, text: string, mid: string, echo = false) {
  return { object, entry: [{ id: accountId, time: Date.now(), messaging: [{ sender: { id: echo ? accountId : senderId }, recipient: { id: echo ? senderId : accountId }, timestamp: Date.now(),
    message: { mid, text, ...(echo ? { is_echo: true } : {}) } }] }] };
}
