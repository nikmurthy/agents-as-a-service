// Turns the raw reason a reply failed to send ("WhatsApp API 401: Authentication Error") into something the owner can act on.
// Pure and free of personal data: it only reads the error text and the route.

export type SendErrorKind =
  | "token_expired" | "account_restricted" | "payment_problem" | "window_closed" | "not_connected"
  | "opted_out" | "no_contact" | "test_business" | "rate_limited" | "other";

export interface SendProblem {
  kind: SendErrorKind;
  /** One plain-English line for the home banner and the audit trail. */
  title: string;
  /** What to press. "connections" opens Connections, "write" means write your own reply, "link" opens `href`. */
  fix?: { label: string; to: "connections" | "write" | "link"; href?: string };
  /** True when pressing "Try again" can work once the connection is healthy. */
  retryable: boolean;
  /** The kind of channel connection to mark as broken (token expired, account restricted), if any. Email is handled where tokens refresh. */
  breaksConnection?: "whatsapp" | "facebook_page" | "instagram";
}

const CHANNEL: Record<string, string> = {
  whatsapp: "WhatsApp", email: "Email", facebook: "Facebook Messenger", instagram: "Instagram",
  google_review: "Google reviews", checkatrade_message: "Checkatrade", sms: "Text", phone: "Phone",
};
const META_BUSINESS = "https://business.facebook.com/";

/** Strips anything that looks like a token and caps the length, so an error text can be stored and shown safely. */
export function cleanReason(raw: unknown): string {
  return String(raw ?? "").replace(/[A-Za-z0-9_\-.]{32,}/g, "…").replace(/\s+/g, " ").trim().slice(0, 300);
}

const connectionFor = (route: string | null | undefined): SendProblem["breaksConnection"] =>
  route === "whatsapp" ? "whatsapp" : route === "facebook" ? "facebook_page" : route === "instagram" ? "instagram" : undefined;

export function explainSendError(raw: string | null | undefined, route?: string | null): SendProblem {
  const r = String(raw ?? "");
  const channel = CHANNEL[route ?? ""] ?? "The channel";
  const reconnect = { label: `Reconnect ${channel}`, to: "connections" as const };

  if (/locked or restricted|restricted your whatsapp|account (is )?(locked|restricted|disabled)/i.test(r))
    return { kind: "account_restricted", title: `${channel} account restricted by Meta`, retryable: true, breaksConnection: connectionFor(route),
      fix: { label: "Check your Meta account", to: "link", href: META_BUSINESS } };
  if (/payment problem|payment settings/i.test(r))
    return { kind: "payment_problem", title: `Meta has a payment problem with your ${channel} account`, retryable: true,
      fix: { label: "Check your Meta account", to: "link", href: META_BUSINESS } };
  if (/\b401\b|authentication error|access token|session has expired|token (has )?(expired|is invalid)|invalid[_ ]grant|unauthori[sz]ed/i.test(r))
    return { kind: "token_expired", title: `${channel} connection expired`, retryable: true, breaksConnection: connectionFor(route), fix: reconnect };
  if (/within 24 hours|more than 24 hours/i.test(r))
    return { kind: "window_closed", title: `${channel} only allows replies within 24 hours of the customer's last message`, retryable: false,
      fix: { label: "Write your own reply", to: "write" } };
  if (/isn't connected|not connected/i.test(r))
    return { kind: "not_connected", title: `${channel} isn't connected`, retryable: true, fix: reconnect };
  if (/opted out/i.test(r))
    return { kind: "opted_out", title: "This person has opted out of messages", retryable: false };
  if (/no mobile number|no email address|hasn't messaged/i.test(r))
    return { kind: "no_contact", title: "There's no way to reach this customer on that channel", retryable: false, fix: { label: "Write your own reply", to: "write" } };
  if (/test business/i.test(r))
    return { kind: "test_business", title: "This is a test business, so nothing is sent to anyone", retryable: false };
  if (/too many messages|\b429\b/i.test(r))
    return { kind: "rate_limited", title: "Sending too fast. Try again shortly", retryable: true };
  return { kind: "other", title: "Couldn't send the reply", retryable: true };
}
