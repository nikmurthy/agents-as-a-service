import type { Db } from "../db.js";
import { one, withTenant, withTenantSession } from "../db.js";
import { simulate } from "./try-enquiry.js";
import type { BookingResult, DraftResult, ReplyRoute, ReviewResult, RunEvent, Tenant, TriageResult } from "../types.js";
import { loadTenant, useCaseEnabled } from "../tenants.js";
import { loadAgents } from "../agents/registry.js";
import { runAgent } from "../agents/runner.js";
import type { ToolContext } from "../agents/tools.js";
import { modelView } from "../privacy.js";
import { locationOfConversation } from "../locations.js";
import { canOfferTimes, confirmHold, createHold, isFree, openHolds, releaseHold } from "../calendar.js";
import { getConnection } from "../connections.js";
import { audit } from "../audit.js";
import { isNewLead, recordLead, suggestForLead } from "../leads.js";
import { approveOrAsk, categorise, queueNext } from "../automation.js";
import { BookingSystemError } from "../integrations/booking.js";
import { personalDataInReply } from "../privacy.js";
import { leadPushFor, queueLeadPush } from "../lead-push.js";

export interface BookingConfig { mode?: "owner" | "link"; system?: string; link?: string }

/** Puts the booking link in a reply that left it out: before the sign-off when there is one. */
export function withBookingLink(reply: string, link: string): string {
  const line = `You can book a time that suits you here: ${link}`;
  const parts = reply.trimEnd().split(/\n\n/);
  if (parts.length > 1 && parts[parts.length - 1].length <= 60) return [...parts.slice(0, -1), line, parts[parts.length - 1]].join("\n\n");
  return `${reply.trimEnd()}\n\n${line}`;
}

const ESCALATE_INTENTS = new Set(["emergency", "complaint", "clinical_question"]);

/**
 * Use cases "answer enquiries" + "book appointments", for one inbound message:
 * triage -> (booking) -> draft -> independent review -> waits in the Inbox for the owner (or sends, if automated).
 * Agents judge; the fixed rules here decide what is allowed. Nothing reaches a customer without the owner's approval.
 */
/** `opts.customer`: the owner said "It's a customer" about a message that was set aside, so triage can't set it aside again. */
export async function answerEnquiry(tenantId: string, messageId: string, now = new Date(), opts: { customer?: boolean } = {}): Promise<void> {
  const pushes: { connId: string; conversationId: string }[] = [];
  let watch: { conversationId: string; known: boolean; view: ReturnType<typeof modelView>; route: string } | undefined;
  await withTenantSession(tenantId, async (db) => {
    if (!(await useCaseEnabled(db, "answer_enquiries"))) return;
    if (!opts.customer && await one(db, "select 1 from runs where message_id = $1 and status = 'done'", [messageId])) return; // already handled

    const tenant = await loadTenant(db, tenantId);
    if (tenant.status === "watching") {
      // Watch mode: nothing is drafted for sending, held or sent. After this transaction, a dry run shows what
      // WorkBot would have done and why (observe, below).
      const m = await one(db,
        `select m.channel, m.received_at, m.from_name, m.subject, m.body, m.structured, m.attachments, m.conversation_id, ct.name as contact_name,
                exists (select 1 from messages p where p.conversation_id = m.conversation_id and p.id <> m.id) as known
         from messages m join conversations c on c.id = m.conversation_id join contacts ct on ct.id = c.contact_id where m.id = $1`, [messageId]);
      await db.query("insert into runs (tenant_id, message_id, use_case, status, outcome, outcome_reason, finished_at) values (app_current_tenant(), $1, 'answer_enquiries', 'done', 'skipped', 'Watch mode', now())",
        [messageId]);
      if (m) watch = { conversationId: m.conversation_id, known: m.known,
        view: modelView({ channel: m.channel, receivedAt: m.received_at.toISOString(), fromName: m.from_name ?? m.contact_name, subject: m.subject, text: m.body ?? "", structured: m.structured, attachments: m.attachments }),
        route: m.channel === "whatsapp" ? "whatsapp" : ["facebook", "instagram", "messenger"].includes(m.channel) ? m.channel : "email" };
      return;
    }
    if (tenant.status !== "active") {
      // Onboarding or paused: keep the message, don't act on it.
      await db.query("insert into runs (tenant_id, message_id, use_case, status, outcome, outcome_reason, finished_at) values (app_current_tenant(), $1, 'answer_enquiries', 'done', 'skipped', $2, now())",
        [messageId, `Business is ${tenant.status}`]);
      return;
    }
    const msg = await one(db,
      `select m.*, c.contact_id, c.id as conv_id, c.whatsapp_window_closes_at, ct.name as contact_name,
              (select value from contact_identities i where i.contact_id = c.contact_id and kind = 'email' limit 1) as email,
              (select value from contact_identities i where i.contact_id = c.contact_id and kind = 'phone' limit 1) as phone,
              (select value from contact_identities i where i.contact_id = c.contact_id and kind = 'facebook' limit 1) as facebook,
              (select value from contact_identities i where i.contact_id = c.contact_id and kind = 'instagram' limit 1) as instagram,
              c.dm_window_closes_at,
              exists (select 1 from messages p where p.conversation_id = c.id and p.id <> m.id) as known
       from messages m join conversations c on c.id = m.conversation_id join contacts ct on ct.id = c.contact_id where m.id = $1`, [messageId]);
    if (!msg) return;

    const run = await one<{ id: string }>(db,
      "insert into runs (tenant_id, message_id, use_case) values (app_current_tenant(), $1, 'answer_enquiries') returning id", [messageId]);
    const events: RunEvent[] = [];
    const log = async () => {
      for (const e of events.splice(0)) {
        await db.query(
          "insert into run_events (tenant_id, run_id, step, agent, agent_version, model, input_tokens, output_tokens, ms, detail) values (app_current_tenant(), $1, $2, $3, $4, $5, $6, $7, $8, $9)",
          [run!.id, e.step, e.agent ?? null, e.agentVersion ?? null, e.model ?? null, e.inputTokens ?? null, e.outputTokens ?? null, e.ms ?? null, e.detail ?? null]);
      }
    };
    const finish = async (outcome: string, reason: string, extra: { triage?: TriageResult; booking?: BookingResult & { holdIds?: string[] } } = {}) => {
      await log();
      await db.query("update runs set status = 'done', outcome = $2, outcome_reason = $3, triage = $4, booking = $5, finished_at = now() where id = $1",
        [run!.id, outcome, reason, extra.triage ?? null, extra.booking ?? null]);
      await audit(db, { tenantId, actor: "system", action: `run.${outcome}`, entity: "run", entityId: run!.id });
    };

    try {
      const agents = await loadAgents(db, (tenant.settings as any).agentVersions ?? {});
      const ctx: ToolContext = { db, tenant, conversationId: msg.conv_id, contactId: msg.contact_id, now };
      const view = modelView({ channel: msg.channel, receivedAt: msg.received_at.toISOString(), fromName: msg.from_name ?? msg.contact_name, subject: msg.subject, text: msg.body ?? "", structured: msg.structured, attachments: msg.attachments });
      const offered = (await openHolds(db, msg.conv_id, tenant.settings.timezone)).filter((h) => h.status === "held");

      // 1. Triage
      const triage = await runAgent<TriageResult>(agents.triage, { message: view, knownCustomer: msg.known, offeredTimes: offered, services: tenant.settings.services.map((s) => s.name) }, ctx, events);
      if (opts.customer) { // the owner overruled the set-aside: code decides, not the agent
        if (triage.nextStep === "ignore") triage.nextStep = "reply_with_info";
        if (triage.intent === "spam") triage.intent = "other";
      }
      // A new Checkatrade lead: suggest "I'm interested" or "Not for me" (the owner does it in Checkatrade by hand).
      const lead = msg.channel === "checkatrade" && isNewLead(msg.structured) ? suggestForLead(triage) : undefined;
      if (lead) await recordLead(db, { id: messageId, conv_id: msg.conv_id, structured: msg.structured }, lead);
      // A Checkatrade lead to turn down shows in the Inbox with the steps (Checkatrade has no API for it).
      // Agents judge; code decides: only spam and personal chats are set aside. A real enquiry, even for work the
      // business doesn't list, always gets a reply drafted for the owner to approve.
      if (triage.nextStep === "ignore" && triage.intent !== "spam" && triage.intent !== "other") triage.nextStep = "reply_with_info";
      if (triage.intent === "spam" || triage.nextStep === "ignore")
        return finish("ignored", String(triage.reason ?? "").trim().slice(0, 300) || "Spam or a personal message.", { triage });
      // Someone new: add them to the business's job system (Jobber), once this run has saved.
      if (!msg.known) for (const connId of await leadPushFor(db)) pushes.push({ connId, conversationId: msg.conv_id });
      const mustEscalate = triage.urgency === "emergency" || triage.nextStep === "escalate" || ESCALATE_INTENTS.has(triage.intent);

      // 2. Booking (only with the use case on, a calendar connected, and nothing that needs the owner first)
      let booking: (BookingResult & { holdIds?: string[]; problem?: string }) | undefined;
      const wantsBooking = ["book_visit", "book_consultation", "confirm_booking", "reschedule"].includes(triage.nextStep);
      // Flows → Booking: "offer times" needs the use case on and a calendar; otherwise the owner arranges the time.
      const bookingCfg = await one<{ enabled: boolean; config: BookingConfig }>(db, "select enabled, config from tenant_use_cases where use_case = 'book_appointments'");
      const offersTimes = !!bookingCfg?.enabled && (await canOfferTimes(db));
      // Or the business takes bookings in its own system (Halaxy, Cliniko, Fresha...): send its booking link.
      const bookingLink = !offersTimes && bookingCfg?.config?.mode === "link" ? bookingCfg.config.link : undefined;
      if (wantsBooking && !mustEscalate && triage.inServiceArea !== false && offersTimes) {
        booking = await runAgent<BookingResult>(agents.booking, { message: view, triage, offeredTimes: offered }, ctx, events);
        booking = await applyBooking(db, tenant, booking, msg, offered, now, events);
      }

      // 3. Reply route
      // WhatsApp only allows a free-form reply within 24 hours of the customer's last WhatsApp message.
      const whatsappOpen = !!msg.whatsapp_window_closes_at && new Date(msg.whatsapp_window_closes_at) > now;
      const dmOpen = !!msg.dm_window_closes_at && new Date(msg.dm_window_closes_at) > now;
      const route = await chooseRoute(db, tenant, msg.channel, { email: msg.email, phone: msg.phone, facebook: msg.facebook, instagram: msg.instagram }, { whatsappOpen, dmOpen });
      events.push({ step: "reply_route", detail: route });

      // 4. Draft and independent review
      const draftInput = {
        message: view,
        channel: { kind: msg.channel, replyVia: route, replyStyle: ["whatsapp", "checkatrade_message", "sms", "facebook", "instagram"].includes(route) ? "short" : "email" },
        // If the booking system said no, the reply says the owner will confirm the time (and the owner is told why).
        triage, booking: booking && !booking.problem ? { action: booking.action, slots: booking.slots } : undefined, proposedSlots: booking?.slots ?? [],
        bookingPolicy: wantsBooking && (!booking || booking.problem) ? (bookingLink && !booking ? "booking_link" : "owner_arranges") : undefined,
        bookingLink: wantsBooking && !booking ? bookingLink : undefined,
      };
      const draft = await runAgent<DraftResult>(agents.drafting, draftInput, ctx, events);
      // The link must be in the reply, whatever the agent wrote.
      if (wantsBooking && !booking && bookingLink && !draft.replyText.includes(bookingLink)) {
        draft.replyText = withBookingLink(draft.replyText, bookingLink);
        events.push({ step: "guard", detail: "added the booking link the reply left out" });
      }
      const review = await runAgent<ReviewResult>(agents.reviewer, { message: view, triage, proposedSlots: booking?.slots ?? [], draft }, ctx, events);
      const minScore = Math.min(...Object.values(review.scores));
      const passed = review.pass && minScore >= tenant.settings.reviewerPassScore;

      const attention = mustEscalate ? `Needs you: ${triage.reason}`
        : booking?.problem ? `Needs you: the customer picked a time but the booking couldn't be made. ${booking.problem}`
        : personalDataInReply(draft.replyText) ? `Check personal details: ${personalDataInReply(draft.replyText)}`
        : !passed ? `Check carefully: ${review.issues.join(" ") || "reviewer score low"}`
        : draft.needsHumanBeforeSending || triage.needsHuman ? "Agent asked you to check this one." : null;

      // A new Checkatrade lead needs the owner's decision in Checkatrade, so it is never automated.
      const category = lead ? undefined : categorise(triage, booking, mustEscalate);
      const d = await one<{ id: string }>(db,
        `insert into drafts (tenant_id, run_id, conversation_id, reply_route, body, original_body, review, needs_attention, attention_reason, category, agent_input, agent_version)
         values (app_current_tenant(), $1, $2, $3, $4, $4, $5, $6, $7, $8, $9, $10) returning id`,
        [run!.id, msg.conv_id, route, draft.replyText, { ...review, internalNote: draft.internalNote }, !!attention, attention, category ?? null,
         JSON.stringify(draftInput), agents.drafting.version]);  // kept so a new drafting version can be tested on real enquiries (src/learning)
      await finish(mustEscalate ? "escalated" : attention ? "needs_attention" : "ready_for_approval", attention ?? "Draft passed review.", { triage, booking });
      await queueNext(await approveOrAsk(db, tenant, d!.id)); // statements here commit as they run
    } catch (e: any) {
      await log();
      await db.query("update runs set status = 'failed', error = $2, finished_at = now() where id = $1", [run!.id, String(e?.message ?? e).slice(0, 2000)]);
      throw e; // the queue retries
    }
  });
  for (const p of pushes) await queueLeadPush(tenantId, p.connId, p.conversationId);
  if (watch) await observe(tenantId, messageId, watch, now);
}

/** Watch mode: work out what WorkBot would have done with a real message, and keep it for the owner to read. */
async function observe(tenantId: string, messageId: string, w: { conversationId: string; known: boolean; view: ReturnType<typeof modelView>; route: string }, now: Date) {
  const r = await simulate(tenantId, { view: w.view, route: w.route, knownCustomer: w.known }, now);
  await withTenant(tenantId, async (db) => {
    const saved = await one<{ id: string }>(db,
      `insert into observations (tenant_id, message_id, conversation_id, steps, reply, route, review) values (app_current_tenant(), $1, $2, $3, $4, $5, $6)
       on conflict (message_id) do nothing returning id`,
      [messageId, w.conversationId, JSON.stringify(r.steps), r.reply ?? null, r.route, r.review ? JSON.stringify(r.review) : null]);
    if (saved) await audit(db, { tenantId, actor: "system", action: "run.observed", entity: "observation", entityId: saved.id });
  });
}

/** Turns the booking agent's decision into diary changes, after checking it against the real diary. */
async function applyBooking(db: Db, tenant: Tenant, b: BookingResult, msg: any, offered: { holdId: string }[], now: Date, events: RunEvent[]) {
  const holdIds: string[] = [];
  if (b.action === "confirm_slot") {
    if (b.holdId && offered.some((o) => o.holdId === b.holdId)) {
      try {
        await confirmHold(db, b.holdId, msg.contact_name ?? msg.from_name, tenant.settings.timezone);
      } catch (e) {
        if (!(e instanceof BookingSystemError)) throw e;
        // The booking system said no: keep the time held and hand it to the owner.
        events.push({ step: "guard", detail: `booking system: ${e.message}` });
        return { ...b, action: "none" as const, slots: [], problem: e.message };
      }
      events.push({ step: "booking", detail: `confirmed hold ${b.holdId}` });
      return { ...b, holdIds: [b.holdId] };
    }
    events.push({ step: "guard", detail: "booking agent confirmed a time we hadn't offered: ignored" });
    return { ...b, action: "none" as const, slots: [] };
  }
  if (b.action === "propose_slots" || b.action === "move_appointment") {
    const location = await locationOfConversation(db, msg.conv_id);
    const valid = [];
    for (const s of b.slots.slice(0, 3)) if (await isFree(db, tenant, now, s, location)) valid.push(s);
    if (valid.length < b.slots.length) events.push({ step: "guard", detail: `removed ${b.slots.length - valid.length} slot(s) not free in the diary` });
    // A fresh offer replaces any earlier unconfirmed one.
    for (const o of offered) await releaseHold(db, o.holdId, "released");
    for (const s of valid) {
      holdIds.push(await createHold(db, tenant, { conversationId: msg.conv_id, contactId: msg.contact_id, contactName: msg.contact_name ?? msg.from_name, service: b.service, slot: s, locationId: location }));
    }
    events.push({ step: "booking", detail: `held ${holdIds.length} slot(s)` });
    return { ...b, slots: valid, holdIds };
  }
  return { ...b, holdIds };
}

/**
 * How to reply: the same way the customer got in touch (owner's choice, Dec 2026), falling back only when that isn't
 * possible (e.g. WhatsApp's 24-hour window has closed, or a website form, which has no reply channel of its own).
 * The old per-business "How replies are sent" setting (settings.replyVia) is no longer used.
 */
export async function chooseRoute(
  db: Db, tenant: Tenant, channel: string, contact: { email?: string; phone?: string; facebook?: string; instagram?: string },
  opts: { whatsappOpen?: boolean; dmOpen?: boolean } = {},
): Promise<ReplyRoute> {
  const hasWa = !!(await getConnection(db, "whatsapp"));
  const hasGmail = !!(await getConnection(db, "gmail")) || !!(await getConnection(db, "outlook"));
  // Messenger and Instagram: only within 24 hours of the person's last message, to someone who messaged that way.
  const dm = async (r: "facebook" | "instagram") => !!contact[r] && opts.dmOpen === true && !!(await getConnection(db, r === "facebook" ? "facebook_page" : "instagram"));
  const dmOk = { facebook: await dm("facebook"), instagram: await dm("instagram") };
  const ok = (r: ReplyRoute) =>
    r === "whatsapp" ? !!contact.phone && hasWa && opts.whatsappOpen !== false
    : r === "email" ? !!contact.email && hasGmail
    : r === "checkatrade_message" ? channel === "checkatrade"
    : r === "sms" || r === "phone" ? !!contact.phone
    : r === "facebook" || r === "instagram" ? dmOk[r]
    : false;
  const fallback: ReplyRoute[] = channel === "facebook" || channel === "instagram" ? [channel, "email", "whatsapp", "phone"]
    : channel === "whatsapp" ? ["whatsapp", "phone"] : channel === "sms" ? ["sms", "whatsapp", "phone"] : channel === "checkatrade" ? ["email", "checkatrade_message", "phone"] : ["email", "whatsapp", "phone"];
  return fallback.find(ok) ?? "phone";
}
