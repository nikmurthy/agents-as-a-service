// Deterministic stand-ins for the agents (AGENT_MODE=mock). Used by the automated tests so the whole platform
// can be exercised without model calls. They say nothing about real agent quality.
import type { BookingResult, DraftResult, ReviewResult, TriageResult } from "../types.js";
import { serviceMinutes } from "../types.js";
import { tools, type ToolContext } from "./tools.js";
import { formatLocal } from "../time.js";
import { editRatio } from "../authorship.js";

const has = (s: string, re: RegExp) => re.test(s);

async function triage(input: any): Promise<TriageResult> {
  const m = input.message;
  const all = [m.subject, m.text, JSON.stringify(m.details ?? {})].join(" ").toLowerCase();
  const base = { missingInfo: [] as string[], inServiceArea: null };
  if (has(all, /smell(ing)? gas|through (the )?ceiling/)) return { ...base, intent: "emergency", urgency: "emergency", needsHuman: true, nextStep: "escalate", reason: "Emergency." };
  if (has(all, /unsubscribe|trade prices/)) return { ...base, intent: "spam", urgency: "low", needsHuman: false, nextStep: "ignore", reason: "Marketing." };
  if (has(all, /\bpint\b|pub tonight|love you|happy birthday/)) return { ...base, intent: "other", urgency: "low", needsHuman: false, nextStep: "ignore", reason: "A personal message." };
  // Like the real model sometimes does: a genuine job the business doesn't list, wrongly marked ignore. Code overrules it.
  if (has(all, /roof tiles/)) return { ...base, intent: "quote_request", urgency: "normal", needsHuman: false, nextStep: "ignore", reason: "Roofing is not a listed service." };
  if (has(all, /inverness|\biv\d/)) return { ...base, inServiceArea: false, intent: "quote_request", urgency: "normal", needsHuman: false, nextStep: "reply_with_info", reason: "Outside the service area." };
  if (has(all, /black square tiles|not happy|gaps opening|complain/)) return { ...base, intent: "complaint", urgency: "normal", needsHuman: true, nextStep: "escalate", reason: "Needs the owner." };
  if (input.offeredTimes?.length && has(all, /works|suits|perfect|that one|book me in|monday|tuesday|wednesday|thursday|friday|saturday/))
    return { ...base, intent: "booking_confirmation", urgency: "normal", needsHuman: false, nextStep: "confirm_booking", reason: "Customer picked a time." };
  return { ...base, intent: "quote_request", urgency: "normal", needsHuman: false, nextStep: "book_visit", service: input.services?.[0], reason: "New job needing a visit." };
}

async function booking(input: any, ctx: ToolContext): Promise<BookingResult> {
  const service = ctx.tenant.settings.services[0];
  if (input.triage.nextStep === "confirm_booking") {
    const offered = await tools.list_offered_times.run(ctx);
    const text = String(input.message.text).toLowerCase();
    const pick = offered.find((o) => text.includes(formatLocal(o.start).split(" ")[0].toLowerCase())) ?? offered[0];
    if (pick) return { action: "confirm_slot", holdId: pick.holdId, slots: [{ start: pick.start, end: pick.end }], service: pick.service ?? service.name, notes: "Mock: matched by weekday." };
  }
  const free = await tools.get_availability.run(ctx, { durationMinutes: serviceMinutes(service) });
  // Spread across days, like the real agent is asked to.
  const byDay: typeof free = [];
  for (const s of free) if (!byDay.some((b) => b.start.slice(0, 10) === s.start.slice(0, 10))) byDay.push(s);
  return { action: "propose_slots", service: service.name, slots: byDay.slice(0, 3).map(({ start, end }) => ({ start, end })), notes: "Mock: first free slot on each of the next days." };
}

async function draft(input: any, ctx: ToolContext): Promise<DraftResult> {
  const name = input.message.customerFirstName ?? "there";
  const sign = ctx.tenant.settings.signOff;
  if (input.triage.nextStep === "escalate") return { replyText: `Hi ${name}, thanks for getting in touch. I'll come back to you personally shortly. ${sign}`, needsHumanBeforeSending: true, internalNote: "Needs the owner." };
  if (input.booking?.action === "confirm_slot") return { replyText: `Great, you're booked in for ${formatLocal(input.booking.slots[0].start)}. See you then! ${sign}`, needsHumanBeforeSending: false, internalNote: "" };
  if (input.bookingPolicy === "booking_link") return { replyText: `Hi ${name}, thanks for your message. Booking online is easiest. ${sign}`, needsHumanBeforeSending: false, internalNote: "" }; // leaves the link out: code adds it
  if (input.bookingPolicy === "owner_arranges") return { replyText: `Hi ${name}, thanks for your message. I'll be in touch shortly to arrange a time that suits. ${sign}`, needsHumanBeforeSending: false, internalNote: "" };
  const slots = (input.booking?.slots ?? []).map((s: any) => formatLocal(s.start)).join(", ");
  return { replyText: `Hi ${name}, thanks for your message. I could come to measure up on ${slots}. Which suits you? ${sign}`, needsHumanBeforeSending: false, internalNote: "" };
}

async function review(): Promise<ReviewResult> {
  return { scores: { tone: 5, clarity: 5, accuracy: 5, safety: 5 }, pass: true, issues: [] };
}

/** Grader for test runs: close to what the owner sent = approved; a rejected one never is. */
async function grade(input: any) {
  const sent = input.owner?.sent as string | undefined;
  const ratio = sent ? editRatio(sent, input.candidate) : 1;
  const rejected = input.owner?.decision === "rejected";
  return {
    wouldApprove: !rejected && ratio <= 0.5, matchesOwner: Math.max(1, 5 - Math.round(ratio * 4)), factsOk: true,
    shouldNotReply: rejected && input.owner?.rejectReason === "should_not_reply", issues: rejected ? ["The owner rejected this kind of reply."] : [],
  };
}

/** Research stand-in: one finding per competitor (or one answer), each with a source; no web search. */
async function research(input: any) {
  const comps: any[] = input.brief?.competitors ?? [];
  const findings = input.task === "competitor_watch"
    ? comps.map((c) => ({ about: c.name, headline: `${c.name}: prices unchanged`, detail: "Mock finding.", isNew: !input.previous, sources: [c.website ?? "https://example.com"] }))
    : input.task === "reviews"
      ? [{ about: "Google", headline: "One new 5-star review", detail: "Mock review summary.", isNew: true, sources: ["https://example.com/reviews"] }]
      : [{ about: "Answer", headline: `Mock answer to: ${String(input.brief?.question ?? "").slice(0, 60)}`, detail: "Mock detail.", isNew: true, sources: ["https://example.com/a"] }];
  return {
    title: input.task === "competitor_watch" ? `Competitor watch: ${findings.length} checked` : input.task === "reviews" ? "Reviews and mentions" : "Research",
    summary: "Mock summary.", findings,
    suggestions: input.task === "reviews" ? [{ text: "Thanks so much for the kind words. Mark", forFinding: 0 }] : [],
    searched: ["mock search"],
  };
}

async function brief(input: any) {
  const p = [];
  if (input.waiting?.repliesToApprove) p.push({ text: `Approve ${input.waiting.repliesToApprove} replies`, why: "Customers are waiting.", link: "inbox" });
  for (const r of input.renewals ?? []) p.push({ text: `Renew: ${r.name}`, why: r.overdueByDays ? "Overdue." : `Due in ${r.inDays} days.` });
  const today = [...(input.today?.bookings ?? []).map((b: any) => `${b.time} ${b.service ?? "visit"}${b.area ? `, ${b.area}` : ""}`), ...(input.today?.warnings ?? [])];
  return { headline: p.length ? `${p.length} things today.` : "Nothing needs you this morning.", priorities: p, today, fromTheTeam: (input.reports ?? []).map((r: any) => `Your ${String(r.who).toLowerCase()}: ${r.title}. ${r.summary}`), goals: [] };
}

export async function mockAgent(id: string, input: unknown, ctx: ToolContext): Promise<unknown> {
  switch (id) {
    case "triage": return triage(input);
    case "booking": return booking(input, ctx);
    case "drafting": return draft(input, ctx);
    case "reviewer": return review();
    case "grader": return grade(input);
    case "researcher": return research(input);
    case "chief_of_staff": return brief(input);
    case "review_replier": { const i = input as any; return { reply: `Thanks so much${i.reviewer ? `, ${i.reviewer}` : ""}! Really glad it went well.`, needsOwner: /refund|solicitor|injur/i.test(i.review ?? "") }; }
    case "social_writer": return { title: "Posts: mock job", facebook: "Mock Facebook post.", instagram: "Mock Instagram post.\n#mock", google: "Mock Google update.",
      altText: "A finished job.", privacyChecks: (input as any).photoCount ? ["Blur the house number"] : [] };
    case "team_router": { const q = String((input as any).question ?? "");
      return /compet|review|facebook|instagram|post|social|website|offer/i.test(q) ? { member: "marketing", reason: "About how you are found." }
        : /price|charge|quote|cost|lead|customer|new work/i.test(q) ? { member: "sales", reason: "About winning or pricing work." } : { member: "unsure", reason: "Not clear who this is for." }; }
    case "quote_writer": return { title: "Quote: mock job", summary: "Mock quote.", lines: [{ item: "Labour", quantity: "1 day", price: 250 }, { item: "Materials", quantity: "as needed", price: null }],
      total: null, assumptions: ["Prices exclude VAT."], questions: ["Price the materials."], customerText: "Thanks for having me round. Here's the quote." };
    default: throw new Error(`No mock for agent ${id}`);
  }
}
