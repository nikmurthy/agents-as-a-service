import { one, withTenant } from "../db.js";
import type { BookingResult, DraftResult, ReviewResult, RunEvent, TriageResult } from "../types.js";
import { loadTenant } from "../tenants.js";
import { loadAgents } from "../agents/registry.js";
import { runAgent } from "../agents/runner.js";
import type { ToolContext } from "../agents/tools.js";
import { modelView } from "../privacy.js";
import { calendarConnection, canOfferTimes, diary, isFree } from "../calendar.js";
import { automationState, categorise, CATEGORIES } from "../automation.js";
import { withBookingLink, type BookingConfig } from "./answer-enquiry.js";
import { formatLocal } from "../time.js";

/**
 * Plays a message through the enquiry flow and shows the reply the customer would get, with the working:
 * what each agent understood and why, the times it checked, the reviewer's scores and the rule that decides
 * what happens next. Used by "Try it" (a pretend message) and by watch mode (a real one).
 * A dry run: it runs inside a read-only transaction, so nothing is saved, nothing is held in the calendar,
 * and nothing is sent. It uses the same agents, settings and rules as a real message.
 */

/** One line of working, e.g. { label: "Urgency", value: "Normal" }. Never contains contact details. */
export interface WorkingLine { label: string; value: string }
export interface TryStep { key: "triage" | "booking" | "reply" | "approve"; title: string; detail: string; flag?: boolean; working?: WorkingLine[] }
export interface TryResult { steps: TryStep[]; reply?: string; route: string; review?: { ok: boolean; note: string } }

const NIL = "00000000-0000-0000-0000-000000000000";
const ESCALATE_INTENTS = new Set(["emergency", "complaint", "clinical_question"]);
const INTENT: Record<TriageResult["intent"], string> = {
  new_job_enquiry: "a new job", quote_request: "a request for a quote", booking_request: "a request to book", booking_confirmation: "someone picking a time",
  reschedule: "a request to move a booking", general_question: "a question", follow_up: "a follow-up", clinical_question: "a health question",
  complaint: "a complaint", emergency: "an emergency", spam: "spam", other: "something unusual",
};
const ROUTE: Record<string, string> = { email: "email", whatsapp: "WhatsApp", sms: "text", phone: "phone", checkatrade_message: "Checkatrade" };

const URGENCY: Record<TriageResult["urgency"], string> = { emergency: "Emergency", high: "High", normal: "Normal", low: "Low" };
const NEXT: Record<TriageResult["nextStep"], string> = {
  book_visit: "Offer a visit", book_consultation: "Offer an appointment", confirm_booking: "Confirm the time they picked",
  reschedule: "Move their booking", reply_with_info: "Answer with information", escalate: "Pass to you", ignore: "Set aside",
};
const yesNo = (b: boolean | null | undefined) => (b == null ? "Not sure" : b ? "Yes" : "No");
const agentLine = (events: RunEvent[], agent: string): WorkingLine[] => {
  const e = events.filter((x) => x.agent === agent).at(-1);
  const who: Record<string, string> = { triage: "Read by", booking: "Times found by", drafting: "Written by", reviewer: "Checked by" };
  return e?.model ? [{ label: who[agent] ?? "Agent", value: `${agent} v${e.agentVersion ?? "?"} on ${e.model}${e.ms ? `, ${(e.ms / 1000).toFixed(1)}s` : ""}` }] : [];
};

/** Try it: a pretend message from a new customer. */
export async function tryEnquiry(tenantId: string, text: string, channel: "email" | "whatsapp" = "email", now = new Date()): Promise<TryResult> {
  return simulate(tenantId, { view: modelView({ channel, receivedAt: now.toISOString(), fromName: "Sam Taylor", text }), route: channel === "whatsapp" ? "whatsapp" : "email", knownCustomer: false }, now);
}

/** The dry run itself, for any message already shaped for the model (see modelView). */
export async function simulate(tenantId: string, input: { view: ReturnType<typeof modelView>; route: string; knownCustomer: boolean }, now = new Date()): Promise<TryResult> {
  // A Google token refresh writes to the database, so make sure the token is fresh before going read-only.
  await withTenant(tenantId, async (db) => { const c = await calendarConnection(db); if (c) await diary(db, c); });

  return withTenant(tenantId, async (db) => {
    await db.query("set transaction read only");
    const tenant = await loadTenant(db, tenantId);
    const agents = await loadAgents(db, (tenant.settings as any).agentVersions ?? {});
    const ctx: ToolContext = { db, tenant, conversationId: NIL, contactId: NIL, now };
    const events: RunEvent[] = [];
    const { view, route } = input;
    const channel = route === "whatsapp" ? "whatsapp" : "email";
    const steps: TryStep[] = [];

    const triage = await runAgent<TriageResult>(agents.triage, { message: view, knownCustomer: input.knownCustomer, offeredTimes: [], services: tenant.settings.services.map((s) => s.name) }, ctx, events);
    const mustEscalate = triage.urgency === "emergency" || triage.nextStep === "escalate" || ESCALATE_INTENTS.has(triage.intent);
    steps.push({ key: "triage", title: "Read and sorted", detail: `Looks like ${INTENT[triage.intent] ?? "a message"}${triage.urgency === "high" || triage.urgency === "emergency" ? ", and urgent" : ""}.`, flag: mustEscalate,
      working: [
        { label: "What it is", value: INTENT[triage.intent] ?? triage.intent },
        { label: "Urgency", value: URGENCY[triage.urgency] ?? triage.urgency },
        ...(triage.service ? [{ label: "Service", value: triage.service }] : []),
        ...(triage.postcode ? [{ label: "Area", value: `${triage.postcode} (in your area: ${yesNo(triage.inServiceArea).toLowerCase()})` }] : []),
        { label: "Next step", value: NEXT[triage.nextStep] ?? triage.nextStep },
        ...(triage.missingInfo.length ? [{ label: "Still needs", value: triage.missingInfo.join(", ") }] : []),
        { label: "Why", value: triage.reason },
        ...(mustEscalate ? [{ label: "Rule", value: "Emergencies, complaints and health questions always go to you." }] : []),
        ...agentLine(events, "triage"),
      ] });
    if (triage.intent === "spam" || triage.nextStep === "ignore") {
      steps.push({ key: "reply", title: "No reply", detail: "Spam is set aside. Nothing would be written or sent." });
      return { steps, route };
    }

    const wantsBooking = ["book_visit", "book_consultation", "confirm_booking", "reschedule"].includes(triage.nextStep);
    const cfg = await one<{ enabled: boolean; config: BookingConfig }>(db, "select enabled, config from tenant_use_cases where use_case = 'book_appointments'");
    const offersTimes = !!cfg?.enabled && (await canOfferTimes(db));
    const bookingLink = !offersTimes && cfg?.config?.mode === "link" ? cfg.config.link : undefined;
    let booking: BookingResult | undefined;
    if (!wantsBooking) steps.push({ key: "booking", title: "Booking", detail: "No appointment needed for this one." });
    else if (mustEscalate) steps.push({ key: "booking", title: "Booking", detail: "Left for you: this one needs you first." });
    else if (offersTimes && triage.inServiceArea !== false) {
      const b = await runAgent<BookingResult>(agents.booking, { message: view, triage, offeredTimes: [] }, ctx, events);
      const valid: BookingResult["slots"] = [], rejected: BookingResult["slots"] = [];
      if (b.action === "propose_slots") for (const s of b.slots.slice(0, 3)) (await isFree(db, tenant, now, s) ? valid : rejected).push(s);
      booking = { ...b, slots: valid };
      steps.push({ key: "booking", title: "Found free times", detail: valid.length
        ? `${valid.map((s) => formatLocal(s.start)).join(", ")}. When it's switched on, these are pencilled in your calendar.`
        : "Nothing suitable was free, so the reply won't offer times.",
        working: [
          { label: "Suggested", value: b.slots.length ? b.slots.slice(0, 3).map((s) => formatLocal(s.start)).join(", ") : "None" },
          { label: "Checked against your diary", value: rejected.length ? `${rejected.length} not free, so dropped` : "All free" },
          ...(b.notes ? [{ label: "Why", value: b.notes }] : []),
          ...agentLine(events, "booking"),
        ] });
    } else if (bookingLink) steps.push({ key: "booking", title: "Booking link", detail: "Your booking link goes in the reply." });
    else steps.push({ key: "booking", title: "Booking", detail: "The reply says you'll be in touch to arrange a time." });

    const draft = await runAgent<DraftResult>(agents.drafting, {
      message: view,
      channel: { kind: channel, replyVia: route, replyStyle: route === "whatsapp" ? "short" : "email" },
      triage, booking: booking ? { action: booking.action, slots: booking.slots } : undefined, proposedSlots: booking?.slots ?? [],
      bookingPolicy: wantsBooking && !booking ? (bookingLink ? "booking_link" : "owner_arranges") : undefined,
      bookingLink: wantsBooking && !booking ? bookingLink : undefined,
    }, ctx, events);
    if (wantsBooking && !booking && bookingLink && !draft.replyText.includes(bookingLink)) draft.replyText = withBookingLink(draft.replyText, bookingLink);
    const review = await runAgent<ReviewResult>(agents.reviewer, { message: view, triage, proposedSlots: booking?.slots ?? [], draft }, ctx, events);
    const passed = review.pass && Math.min(...Object.values(review.scores)) >= tenant.settings.reviewerPassScore;
    const sc = review.scores;
    steps.push({ key: "reply", title: "Wrote the reply", detail: passed ? "Checked: looks good." : `Checked: have a closer look. ${review.issues.join(" ")}`.trim(), flag: !passed,
      working: [
        ...(draft.internalNote ? [{ label: "Note from the writer", value: draft.internalNote }] : []),
        { label: "Writer wants you to look", value: yesNo(draft.needsHumanBeforeSending) },
        { label: "Reviewer scores (out of 5)", value: `tone ${sc.tone}, clarity ${sc.clarity}, accuracy ${sc.accuracy}, safety ${sc.safety}` },
        { label: "Your pass mark", value: `${tenant.settings.reviewerPassScore} on every score` },
        ...(review.issues.length ? [{ label: "Reviewer's concerns", value: review.issues.join(" ") }] : []),
        ...agentLine(events, "drafting"), ...agentLine(events, "reviewer"),
      ] });

    const category = categorise(triage, booking, mustEscalate);
    const auto = category ? await automationState(db, category) : undefined;
    steps.push({ key: "approve", title: "You approve", flag: mustEscalate,
      detail: mustEscalate ? "This one would always come to you, marked to look at carefully."
        : category && auto?.state === "on" ? `Would be sent automatically by ${ROUTE[route] ?? route}, because you said yes to "${CATEGORIES[category].label}" (unless it's a spot check).`
        : `Would come to you to approve, then go by ${ROUTE[route] ?? route}.`,
      working: [
        { label: "Kind of reply", value: category ? CATEGORIES[category].label : "Not one that can be automated" },
        { label: "Automatic sending", value: category && auto?.state === "on" ? "On for this kind (with spot checks)" : "Off: you approve it" },
      ] });
    return { steps, reply: draft.replyText, route, review: { ok: passed, note: passed ? "Looks good" : "Have a closer look" } };
  });
}
