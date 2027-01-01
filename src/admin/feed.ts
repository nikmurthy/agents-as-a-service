import { HISTORY_START } from "../clear-history.js";
import type { Db } from "../db.js";
import { many } from "../db.js";
import { CATEGORIES, type Category } from "../automation.js";
import { explainSendError } from "../send-errors.js";

// "What happened": the audit log told as plain sentences for the owner, each saying what happened, to whom, and why.
// Built from ids in the audit log joined to names; message text is never part of it.

export interface FeedItem {
  id: number;
  at: string;
  /** Who acted: you (a person at the business), the assistant, or the customer. Drives the icon and colour. */
  who: "you" | "assistant" | "customer" | "platform";
  text: string;
  why?: string;
  conversationId?: string;
  /** Set when this was an automatic send of a kind that is still automatic: the owner can switch it back to asking. */
  automatic?: Category;
  /** For something sent: who wrote it (WorkBot as written, edited by a person, a person, or WorkBot automatically). */
  authorship?: "agent" | "agent_edited" | "human" | "auto";
  /** For an edited reply: roughly how much was changed, and the draft to compare against. */
  editedPct?: number;
  draftId?: string;
  /** The customer this is about (first name), so the Audit page can group a job's steps under them. */
  customer?: string;
  /** For a pencilled-in time: when, so several offered times can be shown as one line. */
  held?: string;
  /** In a job's audit trail: the agent that did this step, and its version. */
  agent?: { id: string; version?: string | null };
  /** The "message was set aside" line: the job page offers Remove and "It's a customer" on it. */
  setAside?: boolean;
}

const ROUTE: Record<string, string> = { whatsapp: "WhatsApp", email: "email", checkatrade_message: "Checkatrade", sms: "text", phone: "phone", facebook: "Messenger", instagram: "Instagram" };
const CHANNEL: Record<string, string> = { whatsapp: "WhatsApp", email: "email", web_form: "your website form", checkatrade: "Checkatrade", sms: "text", facebook: "Messenger", instagram: "Instagram" };
const USE_CASE: Record<string, string> = {
  answer_enquiries: "Answering enquiries", book_appointments: "Booking", chase_quotes: "Chasing quotes", ask_feedback: "Asking for feedback",
};
const label = (c?: string | null) => (c && c in CATEGORIES ? CATEGORIES[c as Category].label : "");
const first = (s?: string | null) => (s ?? "").trim().split(/\s+/)[0] || "a customer";

/** Short local date and time, e.g. "Tue 25 Nov, 09:00". */
export function shortWhen(d: Date | string, tz: string, withTime = true): string {
  return new Date(d).toLocaleString("en-GB", {
    timeZone: tz, weekday: "short", day: "numeric", month: "short", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export async function feed(db: Db, tz: string, opts: { limit?: number; before?: number; conversationId?: string } = {}): Promise<FeedItem[]> {
  const rows = await many<any>(db,
    `select a.id, a.at, a.actor, a.action, a.entity, a.entity_id, a.detail,
       coalesce(m.name, case when a.actor like 'admin:%' then 'The HeyWorkBot team' end) as actor_name,
       d.kind as draft_kind, d.category, d.reply_route, d.auto_sent, d.conversation_id as draft_conv, dm.name as decided_name,
       coalesce(dc.name, hc.name, mc.name, cc.name, rc.name) as customer,
       h.start_at, h.expires_at, h.service, h.conversation_id as hold_conv, h.status as hold_status, h.booking_connection_id is not null as in_system,
       msg.channel as msg_channel, msg.conversation_id as msg_conv, rm.conversation_id as run_conv, rn.outcome_reason as run_reason,
       (select rr.outcome from runs rr where rr.message_id = msg.id order by rr.created_at desc, rr.id desc limit 1) = 'ignored' as set_aside,
       rn.id is not null as run_exists, msg.id is not null as msg_exists,
       au.state as auto_state, au.updated_at as auto_since,
       ar.state as cat_state, ar.updated_at as cat_since
     from audit_log a
     left join tenant_members m on a.actor = 'member:' || m.id::text
     left join drafts d on a.entity = 'draft' and d.id::text = a.entity_id
     left join tenant_members dm on dm.id = d.decided_by
     left join conversations dv on dv.id = d.conversation_id left join contacts dc on dc.id = dv.contact_id
     left join holds h on a.entity = 'hold' and h.id::text = a.entity_id
     left join contacts hc on hc.id = h.contact_id
     left join messages msg on a.entity = 'message' and msg.id::text = a.entity_id
     left join conversations mv on mv.id = msg.conversation_id left join contacts mc on mc.id = mv.contact_id
     left join conversations cv on a.entity = 'conversation' and cv.id::text = a.entity_id left join contacts cc on cc.id = cv.contact_id
     left join automations au on au.category = d.category
     left join automations ar on a.entity = 'automation' and ar.category = a.entity_id
     left join runs rn on a.entity = 'run' and rn.id::text = a.entity_id
     left join messages rm on rm.id = rn.message_id
     left join conversations rv on rv.id = rm.conversation_id left join contacts rc on rc.id = rv.contact_id
     where ($1::bigint is null or a.id < $1) and ${HISTORY_START}
       and a.action not in ('approval.requested', 'platform.key_tested')
       -- "A reply is ready" is told by the reply itself in the main feed; a job's trail keeps it as a step.
       and ($3::uuid is not null or a.action not in ('run.ready_for_approval', 'run.needs_attention'))
       and ($3::uuid is null or coalesce(d.conversation_id, h.conversation_id, msg.conversation_id, cv.id, rm.conversation_id) = $3)
     order by a.id desc limit $2`, [opts.before ?? null, opts.limit ?? 60, opts.conversationId ?? null]);
  return rows.map((r) => {
    const it = describe(r, tz);
    if (it && r.customer) it.customer = first(r.customer);
    if (it && r.action === "booking.held" && r.start_at) it.held = shortWhen(r.start_at, tz);
    return it;
  }).filter((x): x is FeedItem => !!x);
}

/** What happened to a pencilled-in time since, so old lines don't promise something that's already changed. */
function heldWhy(r: any, name: string, tz: string): string | undefined {
  switch (r.hold_status) {
    case "confirmed": return `${name} picked this time.`;
    case "released": case "cancelled": return "Since freed up: it wasn't needed.";
    case "expired": return `Since freed up: ${name} didn't pick it.`;
    default: return r.expires_at ? `Released on ${shortWhen(r.expires_at, tz, false)} if ${name} doesn't pick it.` : undefined;
  }
}

const COS_NAME: Record<string, string> = { morning_brief: "Your office manager: your morning update is ready", competitor_watch: "Your marketing assistant: the competitor check is ready", research: "Your team: the answer to your question is ready", reviews: "Your marketing assistant: the reviews check is ready" };
const COS_KIND_ADDED: Record<string, string> = { morning_brief: "a morning update", competitor_watch: "keep tabs on competitors", research: "answer a question", reviews: "check my reviews" };
const SYSTEM: Record<string, string> = { cliniko: "Cliniko", halaxy: "Halaxy", calendly: "Calendly", jobber: "Jobber", workable: "Workable" };

/** One audit row as a sentence. Unknown actions are left out rather than shown as jargon. */
export function describe(r: any, tz: string): FeedItem | undefined {
  const base = { id: Number(r.id), at: new Date(r.at).toISOString() };
  const you = r.actor_name ?? "You";
  const name = first(r.customer);
  const by = ROUTE[r.reply_route] ?? r.reply_route;
  const kind = r.draft_kind === "chase" ? "quote follow-up" : r.draft_kind === "feedback" ? "feedback request"
    : r.draft_kind === "rebook" ? "rebooking reminder" : r.draft_kind === "winback" ? "check-in" : r.draft_kind === "invoice" ? "payment reminder" : "reply";
  const conv = r.draft_conv ?? r.hold_conv ?? r.msg_conv ?? r.run_conv ?? (r.entity === "conversation" ? r.entity_id : undefined);
  const item = (who: FeedItem["who"], text: string, why?: string, extra: Partial<FeedItem> = {}): FeedItem =>
    ({ ...base, who, text, ...(why ? { why } : {}), ...(conv ? { conversationId: conv } : {}), ...extra });

  switch (r.action) {
    case "message.removed":
      return item("you", `${you} removed a message that had been set aside.`, undefined, { conversationId: undefined });
    case "message.marked_customer":
      return item("you", `${you} said a set-aside message is from a customer. A reply is being written.`);
    case "message.received":
      if (!r.msg_exists) return undefined; // removed with its conversation
      // Personal chats and spam aren't customers: "A message was set aside" says it without naming them.
      if (r.set_aside) return undefined;
      return item("customer", `New message from ${name} by ${CHANNEL[r.msg_channel] ?? CHANNEL[r.detail?.channel] ?? "message"}.`);
    case "run.escalated":
      return item("assistant", "A message needs you. It looked like a complaint, an emergency or a health question, so it's waiting for you and won't be sent automatically.");
    case "run.ready_for_approval":
      return item("assistant", "A reply is written and waiting for you to check.");
    case "run.needs_attention":
      return item("assistant", "A reply is written, flagged for a closer look before it goes.");
    case "run.ignored":
      if (!r.run_exists) return undefined; // removed with its conversation
      // The triage agent's one-line reason (its rules keep names, contact and health details out of it), so the owner
      // can see why and say "Not a customer?" if it got it wrong.
      return item("assistant", "A message was set aside as spam or a personal chat. Nothing was sent.",
        r.run_reason && r.run_reason !== "Spam or irrelevant." ? r.run_reason : undefined, { setAside: true });
    case "cos.report_ready":
      return item("assistant", `${COS_NAME[r.detail?.kind] ?? "Your team: a report is ready"}.`, r.detail?.searches ? `It ran ${r.detail.searches} web searches.` : undefined);
    case "cos.failed":
      return item("assistant", "Your team couldn't finish a report. It'll try again next time.");
    case "cos.enabled": return item("platform", "The HeyWorkBot team switched on Your team.");
    case "cos.disabled": return item("platform", "The HeyWorkBot team switched off Your team.");
    case "cos.job_added": return item("you", `${you} gave your team a new job: ${COS_KIND_ADDED[r.detail?.kind] ?? "a new check"}.`);
    case "run.observed":
      return item("assistant", "Watch mode: worked out what I'd have done with a message, and why. Nothing was sent or held.");
    case "run.skipped":
      return item("assistant", "A message was kept but not answered, because the business was paused or still being set up.");
    case "booking.held":
      return r.in_system
        ? item("assistant", `Kept ${shortWhen(r.start_at, tz)} free for ${name} while they choose.`, heldWhy(r, name, tz))
        : item("assistant", `Pencilled in ${shortWhen(r.start_at, tz)} in your calendar for ${name}.`, heldWhy(r, name, tz));
    case "booking.confirmed":
      return item("customer", r.in_system
        ? `${name} picked ${shortWhen(r.start_at, tz)}. The other times were released.`
        : `${name} picked ${shortWhen(r.start_at, tz)}. It's booked in your calendar, and the other times were released.`);
    case "booking.made_in_system":
      return item("assistant", `Booked ${name} in ${SYSTEM[r.detail?.system] ?? "your booking system"} for ${shortWhen(r.start_at, tz)}.`);
    case "booking.system_failed":
      return item("assistant", `${SYSTEM[r.detail?.system] ?? "Your booking system"} wouldn't take ${name}'s booking, so it's waiting for you.`, "The time is still kept free. The reason is on the reply.");
    case "booking.cancelled_in_system":
      return item("assistant", `Cancelled ${name}'s booking in ${SYSTEM[r.detail?.system] ?? "your booking system"}.`);
    case "booking.cancel_in_system_failed":
      return item("assistant", `Couldn't cancel ${name}'s booking in your booking system. Please cancel it there yourself.`);
    case "lead.pushed":
      return item("assistant", `Added ${name} to ${SYSTEM[r.detail?.system] ?? "your other system"}.`);
    case "lead.push_failed":
      return item("assistant", `Couldn't add ${name} to ${SYSTEM[r.detail?.system] ?? "your other system"}.`, "The reason is shown in Connections.");
    case "booking.cancelled":
      return item("you", `${you} released ${r.start_at ? shortWhen(r.start_at, tz) : "a time"}${r.customer ? ` for ${name}` : ""}.`);
    case "draft.approved":
      return item("you", `${you} approved the ${kind} to ${name}.`);
    case "draft.edited_and_approved":
      return item("you", `${you} changed the ${kind} to ${name}, then approved it.`);
    case "draft.rejected":
      return item("you", `${you} rejected the ${kind} to ${name}. Nothing was sent.`);
    case "draft.auto_approved":
      return undefined; // told once it's actually sent (reply.sent)
    case "reply.sent": {
      if (r.auto_sent) {
        const still = r.auto_state === "on";
        return item("assistant", `Sent the ${kind} to ${name} automatically by ${by}.`,
          `You said yes to sending "${label(r.category)}" replies automatically${r.auto_since && still ? ` on ${shortWhen(r.auto_since, tz, false)}` : ""}.`,
          { authorship: "auto" as const, draftId: r.entity_id, ...(still ? { automatic: r.category } : {}) });
      }
      // Who wrote what was sent (recorded from December 2026; older lines just say it was sent).
      const approver = r.decided_name ? first(r.decided_name) : "you";
      const tag = { authorship: r.detail?.authorship, draftId: r.entity_id };
      switch (r.detail?.authorship) {
        case "agent": return item("assistant", `${approver === "you" ? "You" : approver} approved WorkBot's ${kind} to ${name}, and it was sent by ${by}.`, "Sent exactly as WorkBot wrote it, with no changes.", tag);
        case "agent_edited": return item("you", `Sent the ${kind} to ${name} by ${by}, after ${approver} changed WorkBot's draft.`,
          `About ${r.detail?.editedPct ?? 1}% of the wording was changed.`, { ...tag, editedPct: r.detail?.editedPct });
        case "human": return item("you", `Sent ${approver === "you" ? "your" : `${approver}'s`} own ${kind} to ${name} by ${by}.`, undefined, tag);
        default: return item("assistant", `Sent the ${kind} to ${name} by ${by}.`);
      }
    }
    case "reply.owner_written":
      return item("you", `${you} wrote to ${name} by ${by}.`, r.detail?.replaced ? "The reply that was waiting for you was dropped, so they only get yours." : undefined);
    case "reply.manual":
      return item("assistant", `Gave you the wording for ${name}, to send yourself by ${by}.`, "This route can't be sent automatically.");
    case "reply.failed": {
      // The plain-English reason on the line, and the exact error text underneath, so the trail says what went wrong.
      const p = explainSendError(r.detail?.reason, r.reply_route);
      return item("assistant", `Couldn't send the ${kind} to ${name}: ${p.title}.`, r.detail?.reason ? `What the service said: ${r.detail.reason}` : undefined);
    }
    case "reply.failed_dismissed":
      return item("you", `${you} put away the ${kind} to ${name} that didn't send.`, "Marked as dealt with another way.");
    case "reply.retried":
      return item("you", `${you} tried the ${kind} to ${name} again.`);
    case "connection.broken":
      return item("assistant", `Your ${({ whatsapp: "WhatsApp", facebook_page: "Facebook", instagram: "Instagram" } as Record<string, string>)[r.detail?.kind] ?? "channel"} connection stopped working: ${r.detail?.title ?? "it was rejected"}.`, "Replies on that channel wait until it's reconnected in Connections.");
    case "review.drafted":
      return item("assistant", `Your marketing assistant suggested a reply to ${r.detail?.stars ? `a ${r.detail.stars}-star` : "a"} Google review.`, r.detail?.forYou ? "This one needs your eye before it's posted." : undefined);
    case "google_business.connected":
      return item("you", `${you} connected the Google Business Profile for reviews.`);
    case "invoice.drafted":
      return item("assistant", `Your bookkeeper wrote a payment reminder to ${name}.`, `Their invoice is ${r.detail?.stage ?? 7} days or more overdue.`);
    case "accounting.connected":
      return item("you", `${you} connected ${({ xero: "Xero", freeagent: "FreeAgent", quickbooks: "QuickBooks" } as Record<string, string>)[r.detail?.kind] ?? "accounting"} for the bookkeeper (read-only).`);
    case "rebook.drafted":
      return item("assistant", `Your salesperson wrote to ${name} about booking their next appointment.`, "Their last one was a while ago and nothing's booked since.");
    case "winback.drafted":
      return item("assistant", `Your salesperson wrote a friendly check-in to ${name}.`, "You haven't heard from them in a while.");
    case "chase.drafted":
      return item("assistant", `Wrote a follow-up to ${name} about their quote.`, "They hadn't replied since you marked the quote as sent.");
    case "feedback.drafted":
      return item("assistant", `Wrote to ${name} asking how the job went.`, "The job was finished, and Feedback is on in Flows.");
    case "feedback.skipped":
      return item("assistant", `Didn't ask ${name} for feedback.`, "They've asked not to be contacted.");
    case "chase.skipped":
      return item("assistant", `Didn't chase ${name}'s quote.`, r.detail?.reason === "opted_out" ? "They've asked not to be contacted." : undefined);
    case "automation.offered":
      return item("assistant", `Offered to send "${label(r.entity_id)}" replies automatically.`, "You'd approved the last few without changing them.");
    case "automation.on":
      return item("you", `${you} said yes to sending "${label(r.entity_id)}" replies automatically.`, "Every few still come to you as a spot check.");
    case "automation.declined":
      return item("you", `${you} chose to keep approving "${label(r.entity_id)}" replies.`);
    case "automation.paused":
      return item("assistant", `Went back to asking you about "${label(r.entity_id)}" replies.`, "You changed or rejected one of them.");
    case "quote.marked_sent":
      return item("you", `${you} marked a quote to ${name} as sent.`);
    case "job.marked_done":
      return item("you", `${you} marked ${name}'s job as done.`);
    case "contact.details_added":
      return item("you", `${you} added ${name}'s contact details. Replies can now go to them directly.`);
    case "settings.updated":
      return item("you", `${you} changed the business settings.`);
    case "reply_style.updated":
      return item("you", `${you} changed how replies sound.`);
    case "use_case.changed":
      return item("you", `${you} changed ${USE_CASE[r.entity_id] ?? "a flow"} in Flows${r.detail?.enabled === false ? " (now off)" : ""}.`);
    case "member.added": return item("you", `${you} added a person.`);
    case "member.updated": return item("you", `${you} changed a person's details.`);
    case "member.removed": return item("you", `${you} removed a person.`);
    case "google.connected": return item("you", "Google was connected.");
    case "booking_system.connected": return item("you", `${you} connected ${SYSTEM[r.detail?.kind] ?? "a booking system"}. Free times now come from there.`);
    case "social.connected": return item("you", r.detail?.instagram ? `${you} connected the Facebook Page and Instagram.` : `${you} connected the Facebook Page for Messenger.`);
    case "outlook.connected": return item("you", "Outlook was connected.");
    case "jobber.connected": return item("you", "Jobber was connected. New enquiries will appear there.");
    case "workable.connected": return item("you", `${you} connected Workable.`);
    case "connection.auto_changed": return item("you", r.detail?.on ? `${you} chose to add new enquiries to Jobber automatically.` : `${you} chose to add people to Jobber only when you say.`);
    case "whatsapp.connected":
      return r.detail?.coexistence
        ? item("you", "Your WhatsApp Business number was connected. You keep using the app as before.", "People saved in your phone are left alone unless they're already customers.")
        : item("you", "A WhatsApp number was connected.");
    case "whatsapp_people.changed":
      return item("you", r.detail?.people === "everyone" ? `${you} chose to answer everyone who messages on WhatsApp.` : `${you} chose to answer only new people and customers on WhatsApp.`);
    case "reply.owner_answered":
      return item("you", `You answered ${name} yourself in WhatsApp.`, r.detail?.dropped ? "So the reply waiting for you was dropped, and nothing else was sent." : undefined);
    case "contact.ignored":
      return item("you", `${you} chose to ignore ${name}. Their messages won't be kept or answered.`, "It was a personal chat, not a customer.");
    case "contact.unignored":
      return item("you", `${you} stopped ignoring ${name}.`);
    case "connection.disabled": return item("you", `${you} switched off a connection.`);
    case "tenant.status_changed":
      return item(r.actor === "system" ? "platform" : "you", `${you} ${r.detail?.to === "paused" ? "paused the business" : r.detail?.to === "active" ? "switched the business on" : r.detail?.to === "watching" ? "switched on watch mode" : "changed the business's status"}.`);
    case "tenant.created": return item("platform", "The business was set up.");
    case "data.exported": return item("you", `${you} exported a person's data.`);
    case "data.erased": return item("you", `${you} erased a person's data.`);
    case "contact.suppressed": return item("you", `${you} marked a person as not to be contacted.`);
    case "summary.sent": return item("assistant", "Sent you this week's summary on WhatsApp.");
    case "retention.applied": return item("assistant", "Old message text was deleted, as your data settings say.");
    default:
      if (/^(web_form|checkatrade_webhook|sms_relay)\.added$/.test(r.action)) return item("you", `${you} added a connection.`);
      return undefined;
  }
}

const AGENT_STEP: Record<string, string> = {
  triage: "Read the message and sorted it",
  booking: "Checked your diary for times",
  drafting: "Wrote a reply in your style",
  reviewer: "Checked the reply's tone and facts",
};
const AGENT_NAME: Record<string, string> = { triage: "Triage agent", booking: "Booking agent", drafting: "Drafting agent", reviewer: "Reviewer agent" };

/**
 * One job's audit trail, oldest first: the "What happened" sentences for this conversation, with the agent steps of
 * each run in between (which agent, which version) and the rules code applied. Never message text.
 */
export async function trail(db: Db, tz: string, conversationId: string): Promise<FeedItem[]> {
  const items = (await feed(db, tz, { conversationId, limit: 300 })).reverse();
  const steps = await many<any>(db,
    `select e.id, e.at, e.step, e.agent, e.agent_version, e.detail
     from run_events e join runs r on r.id = e.run_id join messages m on m.id = r.message_id
     where m.conversation_id = $1 and e.step in ('agent', 'guard', 'reply_route') order by e.at, e.id limit 300`, [conversationId]);
  const stepItems: FeedItem[] = steps.flatMap((e): FeedItem[] => {
    const base = { id: -Number(e.id), at: new Date(e.at).toISOString(), who: "assistant" as const, conversationId };
    if (e.step === "agent" && e.agent) {
      return [{ ...base, text: `${AGENT_NAME[e.agent] ?? "An agent"}: ${(AGENT_STEP[e.agent] ?? "did its part").toLowerCase()}.`, agent: { id: e.agent, version: e.agent_version } }];
    }
    if (e.step === "reply_route") return [{ ...base, text: `Rule: the reply goes by ${ROUTE[e.detail] ?? e.detail}.`, why: "Set in your reply routes." }];
    if (e.step === "guard" && e.detail) return [{ ...base, text: `Rule check: ${e.detail}.`, why: "Checked by code, not by the AI." }];
    return [];
  });
  return [...items, ...stepItems].sort((a, b) => a.at.localeCompare(b.at)); // stable: same-moment entries keep their order
}
