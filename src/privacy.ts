import type { DataTag, InboundMessage } from "./types.js";

// Tag sensitive data on arrival (drives retention, access and erasure) and minimise what reaches models.
const HEALTH = /\b(ibs|chemo\w*|cancer|diabet\w*|gp|doctor|medication|tablets|supplements?|pregnan\w*|allerg\w*|eating disorder|condition|diagnos\w*|symptoms?|treatment|crohn'?s|coeliac)\b/i;
const CHILD = /\b(my (son|daughter|child|kids?|baby|toddler)|\d{1,2}[- ]?(year|month)[- ]?old|baby)\b/i;

export function tagData(m: InboundMessage, pack: string): DataTag[] {
  const tags = new Set<DataTag>(["personal"]);
  const all = [m.subject ?? "", m.text, ...Object.values(m.structured ?? {})].join(" ");
  if (pack === "practitioner" && HEALTH.test(all)) tags.add("health");
  if (CHILD.test(all)) tags.add("child");
  return [...tags];
}

// ---------------------------------------------------------------- personal identifiers
// Two levels. Identifiers nobody needs us to keep (NHS, National Insurance, card and bank numbers, dates of birth,
// hospital or patient record numbers) are masked before a message is even stored. Contact details, home addresses,
// doctors and GP practices are kept for the business but hidden from the AI; it sees the postcode area only.

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const PHONE = /(\+44\s?|0)\d[\d\s]{8,12}\d/g;
const NHS = /\b(\d{3})[ -]?(\d{3})[ -]?(\d{4})\b/g;
const NINO = /\b(?!BG|GB|NK|KN|TN|NT|ZZ)[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D]\b/gi;
const CARD = /\b(?:\d[ -]?){12,18}\d\b/g;
const SORT_CODE = /\b(?:sort\s*code:?\s*)?\d{2}[- ]\d{2}[- ]\d{2}\b/gi;
const ACCOUNT = /\b(?:account|acc|a\/c)\s*(?:no\.?|number|#)?\s*:?\s*\d{8}\b/gi;
const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const DOB = new RegExp(`\\b(?:d\\.?o\\.?b\\.?|date of birth|born(?: on)?)\\s*:?\\s*\\d{1,2}(?:st|nd|rd|th)?[\\s/.-]*(?:\\d{1,2}|${MONTHS})[\\s/.,-]*\\d{2,4}`, "gi");
const RECORD_NO = /\b(?:hospital|patient|mrn|chi|medical record)\s*(?:no\.?|number|#|id)\s*(?:is\s*)?:?\s*[A-Z0-9][A-Z0-9 -]{4,14}[A-Z0-9]\b/gi;
const NHS_LABELLED = /\b(nhs\s*(?:no\.?|number|#)\s*(?:is\s*)?:?\s*)\d[\d -]{8,11}\d\b/gi;
const POSTCODE = /\b([A-Z]{1,2}\d[A-Z\d]?) ?(\d[A-Z]{2})\b/gi;
// A measurement such as "12 square metres" or "20 sq ft" is not an address (Dec 2026: it was hidden from the agents).
const STREET = /\b(?:(?:flat|apartment|apt|unit)\s*\d+[a-z]?,?\s*)?\d{1,4}[a-z]?,?\s+(?:[a-z'’-]+\s+){0,3}(?:road|rd|street|st|avenue|ave|drive|dr|lane|ln|close|crescent|cres|way|place|pl|court|ct|terrace|grove|gardens|gdns|hill|park|square|sq|walk|mews|row|view|rise|parade|green)\b(?!\s*(?:m\b|m2|m²|met(?:re|er)s?|ft\b|feet|foot|yards?|yds?\b|in\b|inch(?:es)?|cm\b|mm\b))\.?/gi;
const DOCTOR = /\bDr\.?\s+[A-Z][a-z'’-]+(?:\s+[A-Z][a-z'’-]+)?/g;
const PRACTICE = /\b(?:[A-Z][a-z'’-]+\s+){1,3}(?:Surgery|Medical Centre|Medical Center|Health Centre|Medical Practice|Group Practice|Health Center)\b/g;

const nhsValid = (d: string) => {
  const n = d.replace(/\D/g, "");
  if (n.length !== 10) return false;
  const sum = [...n.slice(0, 9)].reduce((a, c, i) => a + Number(c) * (10 - i), 0);
  const check = 11 - (sum % 11);
  return (check === 11 ? 0 : check) === Number(n[9]) && check !== 10;
};
const luhn = (d: string) => {
  const n = d.replace(/\D/g, "");
  if (n.length < 13 || n.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < n.length; i++) { let x = Number(n[n.length - 1 - i]); if (i % 2) { x *= 2; if (x > 9) x -= 9; } sum += x; }
  return sum % 10 === 0;
};

/** Identifiers we never keep: masked before a message is stored, and never shown to the AI. */
export function maskIdentifiers(s: string): string {
  return s
    .replace(DOB, "[date of birth]")
    .replace(RECORD_NO, "[record number]")
    .replace(NHS_LABELLED, "$1[NHS number]")
    .replace(CARD, (m) => (luhn(m) ? "[card number]" : m))
    .replace(NHS, (m) => (nhsValid(m) ? "[NHS number]" : m))
    .replace(NINO, "[National Insurance number]")
    .replace(ACCOUNT, "[bank account]")
    .replace(SORT_CODE, (m) => (/sort/i.test(m) ? "[sort code]" : m));   // only when called a sort code: 14-03-85 may be a date
}

/** Everything personal the AI doesn't need: identifiers, contact details, street addresses (postcode area kept), doctors and GP practices, and the customer's full name. */
export function maskForModel(s: string, opts: { names?: (string | null | undefined)[] } = {}): string {
  let out = maskIdentifiers(s)
    .replace(EMAIL, "[email address]")
    .replace(PHONE, "[phone number]")
    .replace(STREET, "[street address]")
    .replace(POSTCODE, (_m, area: string) => `${area.toUpperCase()} [rest of postcode]`)
    .replace(DOCTOR, "[doctor]")
    .replace(PRACTICE, "[GP practice]");
  for (const full of opts.names ?? []) {
    const parts = (full ?? "").trim().split(/\s+/).filter((p) => p.length > 1);
    if (parts.length < 2) continue;
    const last = parts[parts.length - 1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const first = parts[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // "Kit Brown" -> "Kit", "Mrs Brown" -> "Mrs [surname]": the first name is fine, the surname isn't needed.
    out = out.replace(new RegExp(`\\b${first}\\s+(?:[A-Z]\\.?\\s+)?${last}\\b`, "gi"), parts[0])
      .replace(new RegExp(`\\b(Mr|Mrs|Ms|Miss|Mx|Dr)\\.?\\s+${last}\\b`, "gi"), "$1 [surname]");
  }
  return out;
}

/** Signs a reply would give away something it shouldn't, or still has a placeholder in it: the owner checks it first. */
export function personalDataInReply(body: string): string | undefined {
  if (/\[(?:email address|phone number|street address|rest of postcode|doctor|GP practice|surname|date of birth|record number|card number|NHS number|National Insurance number|bank account|sort code)\]/i.test(body)) {
    return "The reply has a gap where someone's personal details were hidden from WorkBot. Fill it in or take it out.";
  }
  if (maskIdentifiers(body) !== body) return "The reply contains an ID, card or bank number, or a date of birth. Take it out before sending.";
  if (/\b(send|share|give|text|email|tell)\b[^.?!]{0,60}\b(nhs number|national insurance|card (number|details)|bank details|sort code|date of birth|medical records?|gp records?)\b/i.test(body)) {
    return "The reply asks the customer for sensitive details by message. Ask for them another way, or not at all.";
  }
  return undefined;
}

/** What agents see: first name only, no contact details, street addresses (postcode area only) or identifiers. */
export function modelView(m: { channel: string; receivedAt: string; fromName?: string | null; subject?: string | null; text: string; structured?: Record<string, string> | null; attachments?: unknown[] | null }) {
  const structured = Object.fromEntries(
    Object.entries(m.structured ?? {})
      .filter(([k]) => !/email|phone|mobile|^name$|name$|customer|address|street|house|dob|birth|nhs|insurance|gp\b|doctor/i.test(k))
      .map(([k, v]) => [k, maskForModel(String(v))]),
  );
  return {
    channel: m.channel,
    receivedAt: m.receivedAt,
    customerFirstName: m.fromName?.split(/\s+/)[0],
    subject: m.subject ? maskForModel(m.subject, { names: [m.fromName] }) : undefined,
    text: maskForModel(m.text, { names: [m.fromName] }),
    details: Object.keys(structured).length ? structured : undefined,
    attachments: m.attachments?.length ? `${m.attachments.length} attachment(s)` : undefined,
  };
}
