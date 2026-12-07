import type { GraphMessage } from "../integrations/microsoft.js";
// Channel parsers: raw payload in, InboundMessage out. No tenant logic here: the caller has already
// resolved which business the payload belongs to from the connection it arrived on.
import type { InboundMessage } from "../types.js";

export function normalisePhone(input?: string): string | undefined {
  if (!input) return undefined;
  const digits = input.replace(/[^\d+]/g, "");
  if (!digits) return undefined;
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("44")) return "+" + digits;
  if (digits.startsWith("0")) return "+44" + digits.slice(1);
  return "+" + digits;
}
export const normaliseEmail = (s?: string) => s?.trim().toLowerCase() || undefined;

export function parseAddress(value: string): { name?: string; email?: string } {
  const m = value.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return { name: m[1].trim() || undefined, email: normaliseEmail(m[2]) };
  return { email: normaliseEmail(value) };
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/(p|h\d|tr|div|li)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/t[dh]>\s*<t[dh][^>]*>/gi, ": ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&pound;/g, "£")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
}

const MOBILE = /(?:\+44\s?7|\b07)\d{3}\s?\d{3}\s?\d{3}\b/;

// ---------------------------------------------------------------- Gmail
/** Decodes a Gmail API message (format=full), walking multipart bodies. Prefers text/plain. */
export function decodeGmail(msg: any): { headers: Record<string, string>; text?: string; html?: string } {
  const headers: Record<string, string> = {};
  for (const h of msg.payload?.headers ?? []) headers[h.name.toLowerCase()] = h.value;
  let text: string | undefined, html: string | undefined;
  const walk = (part: any) => {
    if (!part) return;
    const data = part.body?.data ? Buffer.from(part.body.data, "base64url").toString("utf8") : undefined;
    if (data && part.mimeType === "text/plain" && text === undefined) text = data;
    if (data && part.mimeType === "text/html" && html === undefined) html = data;
    for (const p of part.parts ?? []) walk(p);
  };
  walk(msg.payload);
  return { headers, text, html };
}

/**
 * Reads one Gmail message. Checkatrade emails are read as Checkatrade leads; Checkatrade's other emails
 * (reviews, invoices, account notices) return null so they never become enquiries.
 */
export function parseGmail(msg: any, opts: { checkatradeSenders: string[] }): InboundMessage | null {
  const { headers, text, html } = decodeGmail(msg);
  const from = parseAddress(headers["from"] ?? "");
  const base = {
    channelMessageId: msg.id as string,
    receivedAt: new Date(Number(msg.internalDate)).toISOString(),
  };
  if (isCheckatradeSender(from.email, opts.checkatradeSenders)) {
    const lead = parseCheckatradeEmail({ subject: headers["subject"], html, text });
    // No email thread: a reply by email goes to the customer as a fresh email, never into Checkatrade's notification.
    return lead && { ...base, ...lead };
  }

  const body = (text ?? (html ? htmlToText(html) : "")).trim();
  return {
    ...base,
    email: { threadId: msg.threadId as string, messageId: headers["message-id"] },
    channel: "email",
    from: { name: from.name, email: from.email, phone: normalisePhone(body.match(MOBILE)?.[0]) },
    subject: headers["subject"],
    text: stripQuotedReply(body),
  };
}

/** An Outlook (Microsoft Graph) message, fetched with a plain-text body. */
export function parseOutlook(msg: GraphMessage, opts: { checkatradeSenders: string[] }): InboundMessage | null {
  const email = msg.from?.emailAddress?.address?.toLowerCase();
  const name = msg.from?.emailAddress?.name;
  const raw = msg.body?.content ?? "";
  const text = msg.body?.contentType === "html" ? htmlToText(raw) : raw;
  const base = { channelMessageId: `outlook:${msg.id}`, receivedAt: new Date(msg.receivedDateTime).toISOString() };
  if (isCheckatradeSender(email, opts.checkatradeSenders)) {
    const lead = parseCheckatradeEmail({ subject: msg.subject, html: msg.body?.contentType === "html" ? raw : undefined, text });
    return lead && { ...base, ...lead };
  }
  const body = text.trim();
  return {
    ...base,
    email: { threadId: msg.conversationId ?? msg.id, messageId: msg.internetMessageId, providerId: msg.id },
    channel: "email",
    from: { name: name && name.toLowerCase() !== email ? name : undefined, email, phone: normalisePhone(body.match(MOBILE)?.[0]) },
    subject: msg.subject,
    text: stripQuotedReply(body),
  };
}

export const isCheckatradeSender = (email: string | undefined, extra: string[] = []) =>
  !!email && (extra.includes(email) || /@(.+\.)?checkatrade\.com$/.test(email));

/** Drop the quoted previous message from email replies ("On ... wrote:"). */
export function stripQuotedReply(body: string): string {
  const cut = body.search(/\n(On .{5,80} wrote:|-{2,}\s*Original Message|From: .+\nSent: )/);
  return (cut > 0 ? body.slice(0, cut) : body).trim();
}

// ---------------------------------------------------------------- Checkatrade
// Checkatrade's emails vary by lead type and change over time, so they are read as "Label: value" lines
// (table rows become such lines in htmlToText) against a list of known labels, rather than one exact layout.
const CT_LABELS: Record<string, string[]> = {
  name: ["customer", "customer name", "name", "homeowner", "contact name", "client", "client name"],
  phone: ["phone", "phone number", "telephone", "telephone number", "mobile", "mobile number", "contact number", "tel"],
  email: ["email", "email address", "e-mail", "customer email"],
  description: ["description", "job description", "details", "job details", "message", "customer message", "enquiry", "notes", "additional information"],
  reference: ["job reference", "job ref", "job reference number", "reference", "ref", "job id", "job number", "lead id", "lead reference"],
  job: ["job", "job title", "title", "job type", "category", "trade", "work type", "service"],
  postcode: ["postcode", "post code", "location", "area"],
  start: ["preferred start", "start date", "when", "timeframe", "timescale", "preferred start date"],
};
const CT_CANON = new Map(Object.entries(CT_LABELS).flatMap(([k, ls]) => ls.map((l) => [l, k] as const)));
const NICE: Record<string, string> = { reference: "Job reference", job: "Job", postcode: "Postcode", start: "Preferred start" };
const NOT_ENQUIRY = /\b(review|reviews|feedback|invoice|payment|receipt|statement|direct debit|password|verify|verification|newsletter|webinar|renewal|membership|subscription|vetting|insurance|survey)\b/i;
const ENQUIRY = /\b(lead|leads|enquiry|enquiries|job|request|quote|message|messaged|replied|contacted)\b/i;

/** Reads "Label: value" lines, and a known label on its own line followed by its value. */
export function labelledFields(text: string): { label: string; value: string }[] {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const out: { label: string; value: string }[] = [];
  const known = (l: string) => CT_CANON.has(l.toLowerCase().replace(/[:*]+$/, "").trim());
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^([A-Za-z][A-Za-z '’/()&-]{0,39}?)\s*[:*]+\s*(.+)$/);
    if (m) { out.push({ label: m[1].trim(), value: m[2].trim() }); continue; }
    if (known(lines[i]) && lines[i + 1] && !known(lines[i + 1])) {
      out.push({ label: lines[i].replace(/[:*]+$/, "").trim(), value: lines[i + 1] });
      i++;
    }
  }
  return out;
}

/**
 * A Checkatrade lead or new-message notification email. Returns null for Checkatrade's other emails.
 * The job reference (when there is one) links later messages about the same job to the same conversation.
 */
export function parseCheckatradeEmail(e: { subject?: string; html?: string; text?: string }): Omit<InboundMessage, "channelMessageId" | "receivedAt"> | null {
  const subject = e.subject?.trim() ?? "";
  const body = (e.html ? htmlToText(e.html) : e.text ?? "").trim();
  const found: Record<string, string> = {};
  const structured: Record<string, string> = {};
  for (const { label, value } of labelledFields(body)) {
    const key = CT_CANON.get(label.toLowerCase());
    if (key && !found[key]) found[key] = value;
    if (key && NICE[key]) structured[NICE[key]] ??= value.slice(0, 200);
    else if (!key && label.length <= 30 && value.length <= 200 && !/https?:/i.test(value)) structured[label] ??= value;
  }
  if (!found.reference) {
    const ref = `${subject}\n${body}`.match(/\b(?:job|lead)\s*(?:ref(?:erence)?|id|number|no\.?)\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{3,})\b/i)?.[1];
    if (ref) { found.reference = ref; structured["Job reference"] = ref; }
  }
  const email = normaliseEmail(found.email?.match(/[^\s<>()]+@[^\s<>()]+\.[a-z]{2,}/i)?.[0]);
  const contact = {
    name: found.name?.slice(0, 100),
    email: email && !isCheckatradeSender(email) ? email : undefined,
    phone: normalisePhone(found.phone ?? body.match(MOBILE)?.[0]),
  };
  const isMessage = /\b(new message|sent you a message|messaged you|has replied|replied to you)\b/i.test(subject);
  const isEnquiry = !!found.description || !!contact.phone || !!contact.email || !!found.reference || ENQUIRY.test(subject);
  if ((NOT_ENQUIRY.test(subject) && !found.description) || !isEnquiry) return null;
  structured["Checkatrade email"] = isMessage ? "Message from the customer" : "New lead";
  const link = checkatradeJobLink(`${e.html ?? ""}\n${e.text ?? ""}`);
  if (link) structured["Job link"] = link;
  for (const k of ["name", "phone", "email"]) delete structured[k];
  return {
    channel: "checkatrade",
    from: contact,
    subject: subject || undefined,
    text: (found.description ?? body).slice(0, 5000),
    structured,
  };
}

/** The first link to a job in Checkatrade's members' app (the trade's view of the job), if there is one. */
export function checkatradeJobLink(s: string): string | undefined {
  for (const m of s.matchAll(/https:\/\/(?:[a-z0-9-]+\.)*checkatrade\.com\/[^\s"'<>)]*/gi)) {
    const url = m[0].replace(/&amp;/g, "&").replace(/[.,]+$/, "");
    if (/members|\/jobs?\//i.test(url) && !/unsubscribe|preferences|support|blog/i.test(url)) return url.slice(0, 500);
  }
  return undefined;
}

/** Checkatrade lead delivery webhook (strategic accounts). */
export function parseCheckatradeWebhook(raw: any): InboundMessage {
  const structured: Record<string, string | undefined> = {
    Job: raw.title, Category: raw.category, Postcode: raw.postcode,
    "Preferred start": raw.preferredStart?.option, "Lead type": raw.source,
    "Job reference": raw.jobId, "Job link": typeof raw.tradeWebUrl === "string" ? checkatradeJobLink(raw.tradeWebUrl) : undefined,
  };
  for (const qa of raw.additionalInformation ?? []) structured[qa.question] = qa.answer;
  return {
    channel: "checkatrade",
    channelMessageId: raw.jobId,
    receivedAt: new Date(raw.dateCreated ?? Date.now()).toISOString(),
    from: { name: raw.customerName, email: normaliseEmail(raw.customerEmail), phone: normalisePhone(raw.customerPhone) },
    subject: raw.title,
    text: raw.jobDescription ?? "",
    structured: Object.fromEntries(Object.entries(structured).filter(([, v]) => v)) as Record<string, string>,
    attachments: (raw.media ?? []).map((url: string) => ({ url, kind: "image" })),
  };
}

// ---------------------------------------------------------------- WhatsApp
export interface WaInbound {
  phoneNumberId: string;
  from: string;              // E.164
  name?: string;
  id: string;
  timestamp: string;
  type: string;
  text?: string;
  buttonId?: string;         // interactive button reply id, or template quick-reply payload
}

/** Flattens a WhatsApp Cloud API webhook into its inbound messages (ignores delivery statuses). */
export function parseWhatsAppWebhook(body: any): WaInbound[] {
  const out: WaInbound[] = [];
  for (const entry of body?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value;
      if (!v?.messages) continue;
      for (const m of v.messages) {
        const contact = (v.contacts ?? []).find((c: any) => c.wa_id === m.from) ?? v.contacts?.[0];
        out.push({
          phoneNumberId: v.metadata.phone_number_id,
          from: normalisePhone(m.from)!,
          name: contact?.profile?.name,
          id: m.id,
          timestamp: m.timestamp,
          type: m.type,
          text: m.text?.body ?? m.interactive?.button_reply?.title ?? m.button?.text,
          buttonId: m.interactive?.button_reply?.id ?? m.button?.payload,
        });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- Facebook Messenger and Instagram DMs
export interface DmInbound {
  kind: "facebook" | "instagram";
  accountId: string;          // the Page ID (Messenger) or Instagram account ID the message was sent to
  senderId: string;           // Meta's ID for the person on that Page
  id: string; timestamp: number; text?: string; attachments?: { url: string; kind: string }[];
}

/** Flattens a Messenger ("page") or Instagram webhook into the messages people sent (not our own echoes). */
export function parseDmWebhook(body: any): DmInbound[] {
  const kind = body?.object === "page" ? "facebook" : body?.object === "instagram" ? "instagram" : undefined;
  if (!kind) return [];
  const out: DmInbound[] = [];
  for (const entry of body.entry ?? []) {
    for (const ev of entry.messaging ?? []) {
      const m = ev.message;
      if (!m?.mid || m.is_echo || m.is_deleted || !ev.sender?.id || ev.sender.id === String(entry.id)) continue;
      const attachments = (m.attachments ?? []).filter((a: any) => a?.payload?.url).map((a: any) => ({ url: String(a.payload.url), kind: String(a.type ?? "file") }));
      if (!m.text && !attachments.length) continue;
      out.push({ kind, accountId: String(entry.id), senderId: String(ev.sender.id), id: String(m.mid), timestamp: Number(ev.timestamp) || Date.now(),
        text: m.text, attachments: attachments.length ? attachments : undefined });
    }
  }
  return out;
}

export function dmToInbound(d: DmInbound, name?: string): InboundMessage {
  return {
    channel: d.kind, channelMessageId: d.id, receivedAt: new Date(d.timestamp).toISOString(),
    from: { name, [d.kind]: d.senderId },
    text: d.text ?? (d.attachments?.length ? `[${d.attachments.map((a) => a.kind).join(", ")}]` : ""),
    attachments: d.attachments,
  };
}

/** Meta saying a message we sent couldn't be delivered. Sending is accepted first; this arrives seconds later. */
export interface WaFailure { phoneNumberId: string; id: string; code?: number; title?: string; detail?: string }

export function parseWhatsAppFailures(body: any): WaFailure[] {
  const out: WaFailure[] = [];
  for (const entry of body?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const st of change.value?.statuses ?? []) {
        if (st.status !== "failed" || !st.id) continue;
        const e = st.errors?.[0] ?? {};
        out.push({ phoneNumberId: change.value.metadata?.phone_number_id, id: st.id, code: e.code, title: e.title ?? e.message, detail: e.error_data?.details });
      }
    }
  }
  return out;
}

/** A message the owner sent from the WhatsApp Business app on a shared ("coexistence") number. */
export interface WaEcho { phoneNumberId: string; to: string; id: string; timestamp: string; type: string; text?: string }

export function parseWhatsAppEchoes(body: any): WaEcho[] {
  const out: WaEcho[] = [];
  for (const entry of body?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "smb_message_echoes") continue;
      for (const e of change.value?.message_echoes ?? []) {
        const to = normalisePhone(e.to);
        if (!to || !e.id) continue;
        out.push({ phoneNumberId: change.value.metadata?.phone_number_id, to, id: e.id, timestamp: e.timestamp, type: e.type, text: e.text?.body });
      }
    }
  }
  return out;
}

/** Contacts saved in the WhatsApp Business app, sent once after connecting and then as they change. */
export interface WaSavedContact { phoneNumberId: string; phone: string; action: "add" | "remove" }

export function parseWhatsAppContactSync(body: any): WaSavedContact[] {
  const out: WaSavedContact[] = [];
  for (const entry of body?.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "smb_app_state_sync") continue;
      for (const s of change.value?.state_sync ?? []) {
        const phone = normalisePhone(s.contact?.phone_number);
        if (s.type !== "contact" || !phone) continue;
        out.push({ phoneNumberId: change.value.metadata?.phone_number_id, phone, action: s.action === "remove" ? "remove" : "add" });
      }
    }
  }
  return out;
}

export function waToInbound(w: WaInbound): InboundMessage {
  return {
    channel: "whatsapp",
    channelMessageId: w.id,
    receivedAt: new Date(Number(w.timestamp) * 1000).toISOString(),
    from: { name: w.name, phone: w.from },
    text: w.type === "text" ? (w.text ?? "") : `[${w.type} message received: open WhatsApp to view]`,
  };
}

// ---------------------------------------------------------------- Text messages (Mac relay)
/** One text read from the Messages app on the business's Mac by tools/mac-sms-relay. */
export function parseSmsRelay(raw: any): InboundMessage {
  const id = String(raw?.id ?? "").trim();
  const from = normalisePhone(String(raw?.from ?? ""));
  if (!id || !from) throw new Error("A text needs an id and the sender's number");
  const at = new Date(raw.receivedAt ?? Date.now());
  return {
    channel: "sms",
    channelMessageId: id,
    receivedAt: (isNaN(at.getTime()) ? new Date() : at).toISOString(),
    from: { name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 100) : undefined, phone: from },
    text: String(raw.text ?? "").slice(0, 5000),
  };
}

// ---------------------------------------------------------------- Website forms
const pick = (fields: Record<string, string>, ...names: string[]) => {
  for (const [k, v] of Object.entries(fields)) if (names.some((n) => k.toLowerCase().includes(n))) return v;
  return undefined;
};

// Wrappers form builders put the fields in, and keys that are about the submission rather than the person.
const FORM_WRAPPERS = new Set(["fields", "data", "submission", "submissions", "payload", "contact", "form_data", "formdata", "values", "answers", "form_response", "response"]);
const FORM_META = /^(submission ?id|submitted ?at|submission ?time|created ?at|id|form ?id|form ?name|site ?id|instance ?id|attachments|ip|user ?agent|page ?url|referrer|honeypot)$/i;

/**
 * Turns any form builder's webhook into "label → value" pairs: flat ({ Name, Email }), { fields: {...} },
 * Wix / Netlify style { data: {...} }, label/value lists ([{ label, value }] or [{ name, value }]),
 * and nested contact details ({ contact: { name: { first, last } } }). Wix's "field:first_name_7c1a" keys are tidied.
 */
export function formFields(raw: any): Record<string, string> {
  const out: Record<string, string> = {};
  const tidy = (k: string) => k.replace(/^field:/i, "").replace(/_[0-9a-f]{3,}$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  const add = (k: string, v: unknown) => {
    if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") return;
    const key = tidy(k);
    const val = String(v).trim();
    if (!key || !val || FORM_META.test(key) || key in out) return;
    out[key] = val;
  };
  const walk = (o: any, prefix: string, depth: number) => {
    if (o == null || depth > 4) return;
    if (Array.isArray(o)) {
      for (const it of o) {
        if (it && typeof it === "object" && "value" in it) {
          const label = it.label ?? it.title ?? it.name ?? it.key ?? it.field ?? it.question;
          if (Array.isArray(it.value)) add(label ?? prefix, it.value.join(", "));
          else add(String(label ?? prefix), it.value);
        } else walk(it, prefix, depth + 1);
      }
      return;
    }
    if (typeof o !== "object") return;
    for (const [k, v] of Object.entries(o)) {
      if (v && typeof v === "object") walk(v, FORM_WRAPPERS.has(k.toLowerCase()) ? prefix : prefix ? `${prefix} ${k}` : k, depth + 1);
      else add(prefix ? `${prefix} ${k}` : k, v);
    }
  };
  walk(raw, "", 0);
  return out;
}

/** Website form webhook, from our own snippet or any form builder (Wix, Squarespace, Netlify, Formspree, Zapier...). */
export function parseWebForm(raw: any): InboundMessage {
  const f = formFields(raw.fields ?? raw);
  const first = pick(f, "first");
  const last = pick(f, "last", "surname");
  const name = Object.entries(f).find(([k]) => /\bname\b/i.test(k) && !/first|last|sur|company|business|user/i.test(k))?.[1]
    ?? ([first, last].filter(Boolean).join(" ") || undefined);
  const message = pick(f, "message", "help", "enquiry", "inquiry", "details", "comments", "question", "description", "how can") ?? "";
  const structured: Record<string, string> = {};
  for (const [k, v] of Object.entries(f)) if (v !== message) structured[k] = v;
  const meta = raw.data && typeof raw.data === "object" ? { ...raw.data, ...raw } : raw;
  const sub = meta.submissionId ?? meta.submission_id ?? meta.id;
  const at = meta.submittedAt ?? meta.submission_time ?? meta.created_at;
  return {
    channel: "web_form",
    channelMessageId: String(sub ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`),
    receivedAt: new Date(at && !Number.isNaN(Date.parse(at)) ? at : Date.now()).toISOString(),
    from: { name, email: normaliseEmail(pick(f, "email", "e-mail")), phone: normalisePhone(pick(f, "phone", "mobile", "telephone", "tel")) },
    text: message,
    structured,
    attachments: Array.isArray(raw.attachments) ? raw.attachments : undefined,
  };
}
