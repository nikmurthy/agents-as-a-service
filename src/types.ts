export type ChannelKind = "email" | "whatsapp" | "web_form" | "checkatrade" | "sms" | "facebook" | "instagram";
export type ReplyRoute = "whatsapp" | "email" | "checkatrade_message" | "sms" | "phone" | "facebook" | "instagram";
export type DataTag = "personal" | "health" | "child";

/** What every channel parser produces. Tenant is resolved separately, from the connection the payload arrived on. */
export interface InboundMessage {
  channel: ChannelKind;
  channelMessageId: string;
  receivedAt: string;
  from: { name?: string; email?: string; phone?: string; facebook?: string; instagram?: string };   // facebook/instagram: Meta's ID for the person on that Page
  subject?: string;
  text: string;
  structured?: Record<string, string>;
  attachments?: { url: string; kind: string }[];
  email?: { threadId: string; messageId?: string; providerId?: string };   // for replying in the same email thread (providerId: Outlook's message id)
}

export interface TenantSettings {
  tone: string;
  signOff: string;
  timezone: string;                    // IANA, e.g. Europe/London
  services: { name: string; durationMinutes?: number; price?: string }[];
  priceGuide?: { item: string; range: string }[];
  replyGuidance?: string;
  /** No longer used: replies go back the way the customer got in touch (see chooseRoute). */
  replyVia?: Partial<Record<ChannelKind, ReplyRoute[]>>;
  workingHours: { days: number[]; start: string; end: string };   // 1=Mon..7=Sun, "08:00"
  serviceArea?: string[];
  /** Days for quote / measure-up visits (see quote-days.ts). Unset = any working day. */
  quoteDays?: import("./quote-days.js").QuoteDays;
  escalationName: string;
  spotCheckEvery: number;
  reviewerPassScore: number;
  checkatradeSenders?: string[];       // From addresses of Checkatrade lead emails
  retentionDays?: number;              // message bodies deleted after this many days
  replyStyle?: ReplyStyle;             // set in Flows → Reply (not on the Settings form)
  suppliers?: { id: string; name: string; orderEmail: string }[];   // settings only; never shown to an agent
  materials?: Record<string, { item: string; quantity: number; unit: string; supplierId: string }[]>;   // usual materials per service name
}

export interface ReplyStyle {
  preset?: "friendly" | "professional" | "brief" | "custom";
  greeting?: "hi" | "hello" | "dear";
  length?: "short" | "medium" | "detailed";
  emoji?: "never" | "sometimes";
  spelling?: "british" | "american";
  avoid?: string;
  examples?: string[];                 // replies the business wrote, to copy the voice from (emails and phone numbers removed)
}

export interface Tenant { id: string; slug: string; name: string; pack: string; settings: TenantSettings; status: string }

export interface AgentDefinition {
  id: string;
  version: string;
  model: string;
  description: string;
  instructions: string;
  tools: string[];
  output: { name: string; description: string; schema: Record<string, unknown> };
  /** Ceiling for one response, thinking included. */
  maxTokens: number;
  /** How hard the model thinks: "low" for routine steps keeps cost and time down. */
  effort?: "low" | "medium" | "high";
  /** Provider-run tools: "web_search" (Claude only; charged per search). Capped by maxSearches per run. */
  serverTools?: "web_search"[];
  maxSearches?: number;
}

export interface TriageResult {
  intent:
    | "new_job_enquiry" | "quote_request" | "booking_request" | "booking_confirmation" | "reschedule"
    | "general_question" | "follow_up" | "clinical_question" | "complaint" | "emergency" | "spam" | "other";
  urgency: "emergency" | "high" | "normal" | "low";
  service?: string;
  postcode?: string;
  inServiceArea?: boolean | null;
  needsHuman: boolean;
  nextStep: "book_visit" | "book_consultation" | "confirm_booking" | "reschedule" | "reply_with_info" | "escalate" | "ignore";
  missingInfo: string[];
  reason: string;
}

export interface BookingResult {
  action: "propose_slots" | "confirm_slot" | "move_appointment" | "none";
  service?: string;
  slots: { start: string; end: string }[];   // local wall-clock "YYYY-MM-DDTHH:MM" in the tenant's timezone
  holdId?: string;                           // for confirm_slot / move_appointment
  notes: string;
}

export interface DraftResult { replyText: string; needsHumanBeforeSending: boolean; internalNote: string }
export interface ReviewResult { scores: { tone: number; clarity: number; accuracy: number; safety: number }; pass: boolean; issues: string[] }

export interface RunEvent {
  step: string; agent?: string; agentVersion?: string; model?: string;
  inputTokens?: number; outputTokens?: number; ms?: number; detail?: string;
  /** Web searches the provider ran for this agent (charged per search). */
  searches?: number;
}

/** One branch of a business. Every business has at least one (its default, named after the business). */
export interface Location { id: string; name: string; slug: string; timezone: string; active: boolean; is_default: boolean; settings: LocationSettings; monthly_cap: number | null }

/** What one location can set for itself. Anything left out falls back to the business setting. */
export interface LocationSettings {
  workingHours?: { days: number[]; start: string; end: string };
  /** How far apart offered times start, in minutes. Business default is 30. */
  slotMinutes?: number;
  bookingUrl?: string;
  phone?: string;
  whatsapp?: string;
  /** A different Google Calendar id for this location's diary. */
  calendarId?: string;
  /** This location's own quote days; left out means the business's. */
  quoteDays?: import("./quote-days.js").QuoteDays;
}

/** A service with no length set is booked as one hour. */
export const DEFAULT_SERVICE_MINUTES = 60;
export const serviceMinutes = (s: { durationMinutes?: number }) => s.durationMinutes ?? DEFAULT_SERVICE_MINUTES;
