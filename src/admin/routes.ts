import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { z, ZodError, type ZodTypeAny } from "zod";
import { many, one, withAdmin, withTenant } from "../db.js";
import { audit } from "../audit.js";
import { env } from "../env.js";
import { requireUser, requireAdmin, tenantAccess, type Access } from "./auth.js";
import { clearHistory, HISTORY_START } from "../clear-history.js";
import { newBusinessSchema, replyStyleSchema, scrubExample, tenantSettingsSchema, USE_CASES } from "../settings-schema.js";
import { addWebhook, connectWhatsApp, createTenant, HOOK_PATH, setTenantStatus, type HookKind } from "../onboarding.js";
import { googleConnectLink, microsoftConnectLink } from "../google-link.js";
import { PLACEHOLDER, welcomeDraft, welcomeHtml, welcomeText } from "../welcome-email.js";
import { emailFrom } from "../integrations/email.js";
import { whatsappConnectLink } from "../whatsapp-link.js";
import { ignorePerson, stopIgnoring } from "../whatsapp-business.js";
import { isSetAside, markSetAsideAsCustomer, removeSetAside } from "../set-aside.js";
import { approveDraft, dismissFailedSend, editAndApproveDraft, rejectDraft, retryFailedDraft, setRejectReason, REJECT_REASONS, type DecisionResult } from "../decisions.js";
import { explainSendError } from "../send-errors.js";
import { addContactDetails } from "../leads.js";
import { answerOffer, automationState, CATEGORIES, DEFAULT_LEARN_AFTER, learnAfter, unchangedStreak } from "../automation.js";
import { CHASE_AFTER_DAYS } from "../workflows/chase-quotes.js";
import { FEEDBACK_AFTER_DAYS, feedbackWording } from "../workflows/ask-feedback.js";
import { createLocation, listLocations, loadTenant, renameLocation, setLocationActive } from "../tenants.js";
import { locationOfConversation, monthlyCapSchema, setLocationCap, setMemberLocations, updateLocationSettings, visibleLocationIds, memberLocationIds, staffVisibility } from "../locations.js";
import { releaseHold } from "../calendar.js";
import { addDaysLocal, utcToLocal } from "../time.js";
import { clients } from "../integrations/index.js";
import { replyPlan, sendOwnerReply } from "../owner-reply.js";
import { exportPerson, erasePerson, suppress } from "../data-rights.js";
import { normaliseEmail, normalisePhone } from "../channels/parse.js";
import { platformStatus, servicesReady, testService } from "./platform.js";
import { loadAgents } from "../agents/registry.js";
import { agentModels, setAgentModel } from "../agents/model-choice.js";
import { PROVIDER_IDS, PROVIDER_INFO, providerConfigured, providers, type ProviderId } from "../agents/providers/index.js";
import { costUsd } from "../agents/pricing.js";
import { feed, trail } from "./feed.js";
import { weekNumbers } from "../workflows/weekly-summary.js";
import { ownerReport, platformReport } from "../reports.js";
import { switchTemplate, switchablePacks } from "../switch-template.js";
import { workerStatus } from "../worker-watch.js";
import { mergeServicesAndPrices } from "../services-merge.js";
import { createTestBusiness } from "../test-business.js";
import { forgetSeoCache, seoOverrides, sitePages } from "../seo.js";
import { FEATURES, featureModes, featuresFor, setFeatureMode, type FeatureId } from "../features.js";
import { linkReferral, markPaying, referralEnquiries, referralSummary, rewardDue } from "../referrals.js";
import { accountingConnectLink } from "../accounting.js";
import { googleBusinessConnectLink, googleBusinessConnection, googleBusinessToken } from "../google-business.js";
import { ImportError, suggestFromWebsite, suggestionFromGoogle } from "../settings-import.js";
import { ACCOUNTING_NAMES, type AccountingKind } from "../integrations/accounting.js";
import { createProspectPage, listProspectPages, prospectInput } from "../prospect-pages.js";
import { COS_KINDS, DEFAULT_MONTHLY_SEARCHES, MEMBER_NAMES, nextRunAt, routeAsk, searchBudget, type CosKind } from "../workflows/chief-of-staff.js";
import { enqueue } from "../jobs/queue.js";
import { welcomeEmail } from "../signup-emails.js";
import { tryEnquiry } from "../workflows/try-enquiry.js";
import { connectBookingSystem } from "../booking-systems.js";
import { BOOKING_KINDS, BookingSystemError } from "../integrations/booking.js";
import { connectWorkable, jobberConnectLink, LEAD_KINDS, pushLead } from "../lead-push.js";
import { GOAL_KINDS, authorshipSummary, goalsWithProgress, saveGoal, type GoalKind } from "../goals.js";
import { connectFacebookPage, SocialConnectError } from "../social-dms.js";
import { INTEGRATION_IDS, integrationsFor, integrationsOverview, setIntegrationVisibility, type IntegrationId } from "../integration-access.js";

// Admin web app API. Every route checks who is signed in and whether they may use the business in the URL.
// Business-scoped routes only touch data through withTenant, so row-level security is the backstop.
// Secrets are write-only: nothing here ever returns a stored token.

export const admin = new Hono<{ Variables: { access: Access } }>();

admin.onError((e, c) => {
  if (e instanceof ZodError) {
    const issue = e.issues[0];
    return c.json({ error: issue.message, field: issue.path.join("."), issues: e.issues.map((i) => ({ field: i.path.join("."), message: i.message })) }, 400);
  }
  if (e instanceof HTTPException) return c.json({ error: e.message }, e.status);
  console.error("admin api error", e instanceof Error ? e.message : e);
  return c.json({ error: "Something went wrong. Please try again." }, 500);
});

admin.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});
admin.use("*", requireUser);

// Staff at one location don't see another location's customers unless the business has chosen to share them
// (people, location settings). Owners and the HeyWorkBot team see everything. The check is made here, in the query, not in the screen.
type Scope = string[] | null;
async function scopeOf(c: Context, tenantId: string): Promise<Scope> {
  const t = tenantAccess(c, tenantId);
  return withTenant(tenantId, (db) => visibleLocationIds(db, { role: t.role, memberId: t.actor.memberId }));
}
admin.use("/businesses/:id/conversations/:convId/*", async (c, next) => {
  const scope = await scopeOf(c, c.req.param("id"));
  if (scope && !(await withTenant(c.req.param("id"), (db) => one(db, "select 1 from conversations where id::text = $1 and location_id = any($2::uuid[])", [c.req.param("convId"), scope])))) throw notFound();
  await next();
});
admin.use("/businesses/:id/conversations/:convId", async (c, next) => {
  const scope = await scopeOf(c, c.req.param("id"));
  if (scope && !(await withTenant(c.req.param("id"), (db) => one(db, "select 1 from conversations where id::text = $1 and location_id = any($2::uuid[])", [c.req.param("convId"), scope])))) throw notFound();
  await next();
});
admin.use("/businesses/:id/drafts/:draftId/*", async (c, next) => {
  const scope = await scopeOf(c, c.req.param("id"));
  if (scope && !(await withTenant(c.req.param("id"), (db) => one(db,
    "select 1 from drafts d join conversations v on v.id = d.conversation_id where d.id::text = $1 and v.location_id = any($2::uuid[])", [c.req.param("draftId"), scope])))) throw notFound();
  await next();
});
admin.use("/businesses/:id/bookings/:holdId/*", async (c, next) => {
  const scope = await scopeOf(c, c.req.param("id"));
  if (scope && !(await withTenant(c.req.param("id"), (db) => one(db, "select 1 from holds where id::text = $1 and location_id = any($2::uuid[])", [c.req.param("holdId"), scope])))) throw notFound();
  await next();
});

async function parse<S extends ZodTypeAny>(c: Context, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try { raw = await c.req.json(); } catch { throw new HTTPException(400, { message: "Send a JSON body" }); }
  return schema.parse(raw);
}
const notFound = () => new HTTPException(404, { message: "Not found" });
const uuid = (s: string) => { if (!/^[0-9a-f-]{36}$/.test(s)) throw notFound(); return s; };
const limitOf = (c: Context, def = 50, max = 200) => Math.min(Math.max(Number(c.req.query("limit")) || def, 1), max);

// ---------------------------------------------------------------- who am I
admin.get("/me", async (c) => {
  const a = c.get("access");
  // Per person, not per business, so it isn't tenant data: see the user_prefs migration.
  const prefs = await withAdmin((db) => one(db, "select tour_seen_at from user_prefs where user_id = $1", [a.userId]));
  return c.json({
    tourSeen: !!prefs?.tour_seen_at,
    email: a.email, isAdmin: a.isAdmin, adminNeedsTwoFactor: a.needsTwoFactor, needsTwoFactor: a.needsTwoFactor,
    businesses: a.memberships.map((m) => ({ id: m.tenantId, name: m.name, slug: m.slug, status: m.status, role: m.role })),
  });
});

// The first-visit tour has been shown to this person: don't open it by itself again, on any device.
admin.post("/me/tour-seen", async (c) => {
  const a = c.get("access");
  await withAdmin((db) => db.query(
    `insert into user_prefs (user_id, tour_seen_at) values ($1, now())
     on conflict (user_id) do update set tour_seen_at = coalesce(user_prefs.tour_seen_at, excluded.tour_seen_at)`, [a.userId]));
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- businesses (platform admin)
admin.get("/businesses", async (c) => {
  const a = c.get("access");
  if (a.isAdmin) {
    const rows = await withAdmin((db) => many(db,
      `select t.id, t.slug, t.name, t.pack, t.status, t.created_at,
         (select max(received_at) from messages m where m.tenant_id = t.id and m.direction = 'in') as last_message_at,
         (select count(*)::int from drafts d where d.tenant_id = t.id and d.status = 'pending_approval') as drafts_waiting,
         (select count(*)::int from channel_connections k where k.tenant_id = t.id and k.status = 'error') as connection_problems,
         (select count(*)::int from runs r where r.tenant_id = t.id and r.status = 'failed' and r.dismissed_at is null and r.created_at > now() - interval '7 days') as failed_runs
       , t.is_test, t.paying_since,
         ${LOCATIONS_JSON} as locations
       from tenants t order by t.is_test, t.created_at desc`));
    return c.json({ businesses: rows });
  }
  // Owners see every location of their business; staff see only their own.
  const locs = await withAdmin((db) => many<{ tenant_id: string; location_id: string; locations: any[] }>(db,
    `select t.id as tenant_id, m.location_id, ${LOCATIONS_JSON} as locations
     from tenant_members m join tenants t on t.id = m.tenant_id where m.id = any($1::uuid[])`, [a.memberships.map((m) => m.memberId)]));
  return c.json({ businesses: a.memberships.map((m) => {
    const l = locs.find((x) => x.tenant_id === m.tenantId);
    return { id: m.tenantId, slug: m.slug, name: m.name, status: m.status, role: m.role,
      locations: (l?.locations ?? []).filter((x: any) => m.role === "owner" || x.id === l?.location_id) };
  }) });
});

// ---------------------------------------------------------------- locations (a business's branches)
/** The branches of a business as JSON, default first, for the Businesses list and the business screen. */
const LOCATIONS_JSON = `coalesce((select json_agg(json_build_object('id', l.id, 'name', l.name, 'active', l.active, 'isDefault', l.is_default) order by l.is_default desc, l.name)
  from locations l where l.tenant_id = t.id), '[]'::json)`;

admin.post("/businesses/:id/locations", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const { name, timezone } = await parse(c, z.object({ name: z.string().trim().min(1, "A location needs a name").max(120), timezone: z.string().trim().max(60).optional() }));
  const loc = await withTenant(tenantId, (db) => createLocation(db, tenantId, actor.audit, { name, timezone }));
  return c.json({ location: loc }, 201);
});

// Rename a location, or switch it off (it keeps its history; new enquiries on its channels go to the main location instead).
admin.put("/businesses/:id/locations/:locId", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const locId = uuid(c.req.param("locId"));
  const body = await parse(c, z.object({ name: z.string().trim().min(1, "A location needs a name").max(120).optional(), active: z.boolean().optional() }).strict());
  const loc = await withTenant(tenantId, async (db) => {
    let l = await one<any>(db, "select id, name, is_default from locations where id = $1", [locId]);
    if (!l) throw notFound();
    if (body.name !== undefined) l = await renameLocation(db, tenantId, actor.audit, locId, body.name);
    if (body.active !== undefined) await setLocationActive(db, tenantId, actor.audit, locId, body.active).catch((e) => { throw new HTTPException(409, { message: e.message }); });
    return one(db, "select id, name, slug, active, is_default from locations where id = $1", [locId]);
  });
  return c.json({ location: loc });
});

admin.post("/businesses", async (c) => {
  const a = requireAdmin(c);
  const input = await parse(c, newBusinessSchema);
  try {
    const r = await createTenant({ ...input, by: `admin:${a.email}` });
    const welcome = welcomeDraft({ ownerName: input.owner.name, businessName: input.name, link: r.googleLink });
    return c.json({ id: r.id, googleLink: r.googleLink, welcome: { from: emailFrom(), to: input.owner.email, ...welcome } }, 201);
  } catch (e: any) {
    if (e?.code === "23505") throw new HTTPException(409, { message: "That short name is already used by another business" });
    throw e;
  }
});

admin.get("/businesses/:id/welcome-email", async (c) => {
  requireAdmin(c);
  const id = uuid(c.req.param("id"));
  const t = await withTenant(id, async (db) => ({
    business: await one<{ name: string }>(db, "select name from tenants where id = app_current_tenant()"),
    owner: await one<{ name: string; email: string | null }>(db, "select name, email from tenant_members where role = 'owner' and email is not null order by created_at limit 1"),
  }));
  if (!t.business) throw notFound();
  if (!t.owner?.email) throw new HTTPException(409, { message: "This business has no owner email yet. Add one under People first." });
  const draft = welcomeDraft({ ownerName: t.owner.name, businessName: t.business.name, link: googleConnectLink(id) });
  return c.json({ welcome: { from: emailFrom(), to: t.owner.email, ...draft } });
});

// The welcome email: the team reads and edits it, then presses Send. It always goes to the owner on file, from hello@heyworkbot.com.
admin.post("/businesses/:id/welcome-email", async (c) => {
  const a = requireAdmin(c);
  const id = uuid(c.req.param("id"));
  const { subject, text } = await parse(c, z.object({ subject: z.string().trim().min(1).max(200), text: z.string().trim().min(1).max(5000) }));
  if (PLACEHOLDER.test(text)) throw new HTTPException(400, { message: "Fill in the call times first (the lines marked [time 1], [time 2] and [time 3]), or delete those lines." });
  const owner = await withTenant(id, (db) => one<{ email: string | null }>(db, "select email from tenant_members where role = 'owner' and email is not null order by created_at limit 1"));
  if (!owner?.email) throw new HTTPException(409, { message: "This business has no owner email yet. Add one under People first." });
  try {
    await clients.email.send({ to: owner.email, subject, text: welcomeText(text), html: welcomeHtml(text) });
  } catch (e: any) {
    console.warn("welcome email failed:", String(e?.message ?? e).slice(0, 120));
    throw new HTTPException(502, { message: "The email couldn't be sent just now. You can copy it and send it yourself." });
  }
  await withTenant(id, (db) => audit(db, { tenantId: id, actor: `admin:${a.email}`, action: "welcome_email.sent" }));
  return c.json({ ok: true, to: owner.email });
});

// ---------------------------------------------------------------- overview and status
admin.get("/businesses/:id", async (c) => {
  const t = tenantAccess(c, c.req.param("id"));
  const tenantId = t.tenantId;
  const scope = await scopeOf(c, tenantId);
  return c.json(await withTenant(tenantId, async (db) => {
    const business = await one<any>(db, "select id, slug, name, pack, status, created_at, is_test, paying_since, bonus_enquiries from tenants where id = app_current_tenant()");
    if (!business) throw notFound();
    const numbers = await one(db,
      `select
         (select count(*)::int from messages where direction = 'in' and received_at > now() - interval '24 hours') as messages_today,
         -- Counted exactly as the Inbox lists them (same joins, same locations), so the badge never says 1 over an empty Inbox.
         (select count(*)::int from drafts d join conversations v on v.id = d.conversation_id join contacts ct on ct.id = v.contact_id
            where d.status = 'pending_approval' and ($1::uuid[] is null or v.location_id = any($1))) as drafts_waiting,
         (select count(*)::int from drafts where status = 'sent' and decided_at > now() - interval '24 hours') as replies_sent_today,
         (select count(*)::int from holds where status = 'held') as times_held,
         (select count(*)::int from holds where status = 'confirmed' and start_at > now()) as upcoming_bookings`, [scope]);
    const attention = {
      // Only what the owner can still act on. Not a test business (it never sends, by design), not once the
      // customer has had a later reply, and not for ever: after a week it's history, still shown in the conversation.
      failedSends: (business.is_test ? [] : await many(db, `select d.id, d.conversation_id, d.created_at, d.reply_route, (select o.error from outbox o where o.draft_id = d.id) as send_error
                                    from drafts d where d.status = 'failed' and d.created_at > now() - interval '7 days'
                                      and ($1::uuid[] is null or exists (select 1 from conversations v where v.id = d.conversation_id and v.location_id = any($1)))
                                      and not exists (select 1 from messages m where m.conversation_id = d.conversation_id and m.direction = 'out'
                                                        and m.draft_id is distinct from d.id and m.received_at > coalesce(d.decided_at, d.created_at))
                                    order by d.created_at desc limit 20`, [scope]))
        .map((d: any) => ({ ...d, problem: explainSendError(d.send_error, d.reply_route) })),
      flaggedDrafts: await many(db, "select id, conversation_id, attention_reason, created_at from drafts d where status = 'pending_approval' and needs_attention and ($1::uuid[] is null or exists (select 1 from conversations v where v.id = d.conversation_id and v.location_id = any($1))) order by created_at desc limit 20", [scope]),
      brokenConnections: await many(db, "select id, kind, label, last_error from channel_connections where status = 'error'"),
      failedRuns: await many(db, "select id, error, created_at from runs where status = 'failed' and dismissed_at is null and created_at > now() - interval '7 days' order by created_at desc limit 20"),
    };
    const cos = !!(await one(db, "select 1 from tenant_use_cases where use_case = 'chief_of_staff' and enabled"));
    // Owners and the team see every branch; staff see only their own.
    const locations = await many(db,
      `select l.id, l.name, l.active, l.is_default as "isDefault" from locations l
       where $1::uuid is null or l.id = (select location_id from tenant_members where id = $1) order by l.is_default desc, l.name`,
      [t.role === "staff" ? t.actor.memberId : null]);
    return { business: { ...business, features: await featuresFor(tenantId) }, numbers, attention, week: await weekNumbers(db), cos, locations };
  }));
});

// Clears the "messages couldn't be read" alert once someone has looked at it. The failed runs stay in the record.
admin.post("/businesses/:id/failed-runs/dismiss", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const cleared = await withTenant(tenantId, async (db) => {
    const r = await db.query("update runs set dismissed_at = now() where status = 'failed' and dismissed_at is null");
    const n = r.rowCount ?? 0;
    if (n) await audit(db, { tenantId, actor: actor.audit, action: "runs.failed_dismissed", detail: { count: n } });
    return n;
  });
  return c.json({ cleared });
});

// Overview → replies waiting, one at a time: each reply with what the customer said, the most urgent first.
admin.get("/businesses/:id/waiting", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const scope = await scopeOf(c, tenantId);
  const rows = await withTenant(tenantId, (db) => many(db,
    `select d.id, d.conversation_id, d.kind, d.category, d.reply_route, d.body, d.needs_attention, d.attention_reason, d.created_at,
       coalesce((d.review->>'pass')::boolean, true) as review_pass, ct.name,
       (select json_build_object('channel', m.channel, 'subject', m.subject, 'body', left(m.body, 1500), 'at', m.received_at)
          from messages m where m.conversation_id = d.conversation_id and m.direction = 'in' order by m.received_at desc limit 1) as said,
       (select count(*)::int from holds h where h.conversation_id = d.conversation_id and h.status = 'held') as held,
       (d.kind = 'reply' and exists (select 1 from checkatrade_leads l where l.conversation_id = d.conversation_id and l.decision = 'pending')) as lead_pending
     from drafts d join conversations v on v.id = d.conversation_id join contacts ct on ct.id = v.contact_id
     where d.status = 'pending_approval' and ($1::uuid[] is null or v.location_id = any($1)) order by d.needs_attention desc, d.created_at limit 50`, [scope]));
  return c.json({ waiting: rows });
});

admin.get("/businesses/:id/setup", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const ready = servicesReady();
  const t = await withTenant(tenantId, async (db) => ({
    tenant: await one(db, "select status, settings from tenants where id = app_current_tenant()"),
    conns: await many<{ kind: string; status: string }>(db, "select kind, status from channel_connections where status <> 'disconnected'"),
    useCases: await many<{ use_case: string; enabled: boolean }>(db, "select use_case, enabled from tenant_use_cases"),
  }));
  if (!t.tenant) throw notFound();
  const has = (kind: string) => t.conns.some((x) => x.kind === kind && x.status === "active");
  const on = (u: string) => t.useCases.some((x) => x.use_case === u && x.enabled);
  const settings = t.tenant.settings ?? {};
  type SetupStep = { key: string; done: boolean; label: string; why: string; fix: string; needs?: string[]; admin?: boolean; optional?: boolean };
  const bookingMode = t.useCases.some((x) => x.use_case === "book_appointments" && x.enabled) ? "calendar" : "other";
  const list: SetupStep[] = [
    { key: "details", done: Boolean(settings.services?.length && settings.signOff && settings.tone), label: "Your business details",
      why: "Services, prices and sign-off are what the assistant uses to reply in your voice.", fix: "settings", needs: ["Your price list"] },
    { key: "reply", done: Boolean(settings.replyStyle), label: "How replies sound", optional: true,
      why: "Pick a tone and, if you like, paste a reply or two you've written so it sounds like you.", fix: "flows?flow=enquiry&step=reply", needs: ["A reply or two you've sent"] },
    { key: "inbox", done: ["gmail", "outlook", "facebook_page", "instagram", "whatsapp", "web_form", "checkatrade_webhook", "sms_relay"].some(has), label: "Somewhere for enquiries to arrive",
      why: "Connect Gmail, a WhatsApp number, a website form or Checkatrade.", fix: "connections", needs: ["Your Google login"] },
    ...(bookingMode === "calendar" ? [{ key: "calendar", done: has("google_calendar") || has("outlook_calendar") || BOOKING_KINDS.some(has), label: "Your diary connected",
      why: "Booking offers real free times from Google Calendar or your booking system (Cliniko, Halaxy or Calendly).", fix: "connections", needs: ["Your Google login, or your booking system's API key"] }] : []),
  ];
  // Switching on waits for everything that isn't optional.
  // The platform's Claude key is the team's job, so it isn't a step here. It still has to be set before anything can be switched on.
  const ready_ = list.every((x) => x.done || x.optional) && ready.claude;
  const holdUp = !ready.claude ? "The HeyWorkBot team is still setting up the AI service. They'll sort it." : "Finish the steps above first.";
  list.push({ key: "active", done: t.tenant.status === "active", label: "Switch on", why: ready_ ? "Nothing is answered until the business is switched on." : holdUp, fix: "" });
  const steps = list.map((x) => ({ ...x, status: x.done ? "done" : x.key === "active" && !ready_ ? "blocked" : "todo" }));
  const needs = [...new Set(steps.filter((x) => !x.done && !x.admin).flatMap((x) => x.needs ?? []))];
  return c.json({ steps, needs, complete: steps.every((x) => x.done || x.optional) });
});

admin.put("/businesses/:id/status", async (c) => {
  const { tenantId, role, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const { status } = await parse(c, z.object({ status: z.enum(["watching", "active", "paused", "closed"]) }));
  const current = await withTenant(tenantId, (db) => one<{ status: string }>(db, "select status from tenants where id = app_current_tenant()"));
  if (!current) throw notFound();
  if (role !== "admin") {
    // Owners move between watching, on and paused once the team has set them up; onboarding and closing are the team's.
    if (status === "closed" || !["watching", "active", "paused"].includes(current.status)) {
      throw new HTTPException(403, { message: "Ask the HeyWorkBot team to change this" });
    }
  }
  await setTenantStatus(tenantId, status as "watching" | "active" | "paused");
  if (status === "closed") await withAdmin((db) => db.query("update tenants set status = 'closed' where id = $1", [tenantId]));
  await withTenant(tenantId, (db) => audit(db, { tenantId, actor: actor.audit, action: "tenant.status_changed", entity: "tenant", entityId: tenantId, detail: { from: current.status, to: status } }));
  return c.json({ status });
});

// ---------------------------------------------------------------- chief of staff: back-office jobs that report to the owner
// The team switches it on per business and sets the monthly web-search cap; owners set up and run jobs.
const cosJob = z.object({
  kind: z.enum(Object.keys(COS_KINDS) as [CosKind, ...CosKind[]]),
  title: z.string().trim().min(2).max(120).optional(),
  schedule: z.enum(["daily", "weekly", "monthly", "once"]).optional(),
  brief: z.object({
    items: z.string().trim().min(3).max(2000).optional(),     // buyer: the shopping list
    notes: z.string().trim().min(10).max(6000).optional(),
    afterWeeks: z.number().int().min(1).max(104).optional(),  // rebooking: weeks after the last appointment
    afterMonths: z.number().int().min(2).max(36).optional(),  // win-back: months without hearing from them
    note: z.string().trim().max(600).optional(),               // social posts: a line about the job
    photos: z.array(z.object({ mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]), data: z.string().max(2_000_000).regex(/^[A-Za-z0-9+/=]+$/) })).max(3).optional(),
    need: z.string().trim().min(5).max(600).optional(),       // recruiter: who's needed
    competitors: z.array(z.object({ name: z.string().trim().min(1).max(120), website: z.string().trim().url().max(300).optional().or(z.literal("")) })).max(10).optional(),
    question: z.string().trim().min(5).max(600).optional(),
    role: z.enum(["marketing", "sales"]).optional(),          // which team member is asked
    area: z.string().trim().max(120).optional(),
  }).default({}),
});

admin.get("/businesses/:id/cos", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  return c.json(await withTenant(tenantId, async (db) => {
    const uc = await one<{ enabled: boolean; config: any }>(db, "select enabled, config from tenant_use_cases where use_case = 'chief_of_staff'");
    return {
      enabled: !!uc?.enabled, kinds: COS_KINDS, members: MEMBER_NAMES, names: uc?.config?.teamNames ?? {}, budget: await searchBudget(db), status: (await loadTenant(db, tenantId)).status,
      automation: Object.fromEntries((await many<{ category: string; state: string }>(db, "select category, state from automations where category = any($1)", [["rebooking_reminder", "win_back", "invoice_reminder", "review_reply"]])).map((a) => [a.category, a.state])),
      accounting: (await one<{ kind: string; label: string }>(db, "select kind, label from channel_connections where kind in ('xero', 'freeagent', 'quickbooks') and status = 'active' limit 1")) ?? null,
      googleBusiness: (await one<{ label: string }>(db, "select label from channel_connections where kind = 'google_business' and status = 'active' limit 1")) ?? null,
      jobs: await many(db, "select id, kind, title, brief - 'photos' as brief, schedule, enabled, next_run_at, created_at from cos_jobs order by created_at"),
      reports: await many(db, `select r.id, r.job_id, r.kind, r.title, r.status, r.summary, r.error, r.searches, r.read_at, r.created_at, j.brief->>'role' as role
        from cos_reports r left join cos_jobs j on j.id = r.job_id order by r.created_at desc limit 40`),
    };
  }));
});

admin.get("/businesses/:id/cos/reports/:rid", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const rid = z.string().uuid().parse(c.req.param("rid"));
  const r = await withTenant(tenantId, async (db) => {
    await db.query("update cos_reports set read_at = coalesce(read_at, now()) where id = $1", [rid]);
    return one(db, `select r.id, r.job_id, r.kind, r.title, r.status, r.summary, r.body, r.error, r.searches, r.model, r.created_at, r.finished_at, j.brief->>'role' as role
      from cos_reports r left join cos_jobs j on j.id = r.job_id where r.id = $1`, [rid]);
  });
  if (!r) throw new HTTPException(404, { message: "Not found" });
  return c.json(r);
});

admin.put("/businesses/:id/cos/settings", async (c) => {
  requireAdmin(c);
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const b = await parse(c, z.object({ enabled: z.boolean(), monthlySearches: z.number().int().min(0).max(5000).optional() }));
  await withTenant(tenantId, async (db) => {
    await db.query(
      `insert into tenant_use_cases (tenant_id, use_case, enabled, config) values (app_current_tenant(), 'chief_of_staff', $1, jsonb_build_object('monthlySearches', $2::int))
       on conflict (tenant_id, use_case) do update set enabled = excluded.enabled, config = tenant_use_cases.config || excluded.config`,
      [b.enabled, b.monthlySearches ?? DEFAULT_MONTHLY_SEARCHES]);
    await audit(db, { tenantId, actor: actor.audit, action: b.enabled ? "cos.enabled" : "cos.disabled", detail: { monthlySearches: b.monthlySearches ?? DEFAULT_MONTHLY_SEARCHES } });
  });
  return c.json({ ok: true });
});

/** Owners can give each person on "Your team" a name of their own. Stored with the team's settings, so it needs no new table. */
const TEAM_KEYS = ["office", "marketing", "sales", "bookkeeper", "buyer", "recruiter", "funding"] as const;
admin.put("/businesses/:id/cos/team-names", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const b = await parse(c, z.object({
    names: z.partialRecord(z.enum(TEAM_KEYS), z.string().trim().max(20, "Up to 20 characters").regex(/^[\p{L}][\p{L} '’-]*$/u, "Letters only, please").or(z.literal(""))),
  }).strict());
  const names = Object.fromEntries(Object.entries(b.names).filter(([, v]) => v));   // an empty name goes back to the default
  const done = await withTenant(tenantId, async (db) => {
    const r = await one(db, "update tenant_use_cases set config = config || jsonb_build_object('teamNames', $1::jsonb) where use_case = 'chief_of_staff' returning 1", [JSON.stringify(names)]);
    if (r) await audit(db, { tenantId, actor: actor.audit, action: "cos.team_renamed", detail: { members: Object.keys(names) } });
    return !!r;
  });
  if (!done) throw new HTTPException(409, { message: "Your team isn't switched on yet." });
  return c.json({ ok: true, names });
});

admin.post("/businesses/:id/cos/ask", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"), "manage");
  const { question } = await parse(c, z.object({ question: z.string().trim().min(3).max(1000) }));
  const member = await withTenant(tenantId, async (db) => {
    if (!(await one(db, "select 1 from tenant_use_cases where use_case = 'chief_of_staff' and enabled"))) throw new HTTPException(403, { message: "Your team isn't switched on for this business yet" });
    return routeAsk(db, await loadTenant(db, tenantId), question);
  });
  return c.json({ member });
});

admin.post("/businesses/:id/cos/jobs", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const b = await parse(c, cosJob);
  if (b.kind === "competitor_watch" && !b.brief.competitors?.length) throw new HTTPException(400, { message: "Add at least one competitor" });
  if (b.kind === "research" && !b.brief.question) throw new HTTPException(400, { message: "Write the question you'd like answered" });
  if (b.kind === "quote_from_notes" && !b.brief.notes) throw new HTTPException(400, { message: "Paste your notes from the visit or call" });
  if (b.kind === "social_posts" && !b.brief.photos?.length) throw new HTTPException(400, { message: "Add at least one photo of the job" });
  if (b.kind === "buying" && !b.brief.items) throw new HTTPException(400, { message: "List the materials you need" });
  if (b.kind === "hiring" && !b.brief.need) throw new HTTPException(400, { message: "Say who you need, e.g. a labourer for Saturdays" });
  const schedule = b.schedule ?? COS_KINDS[b.kind].schedule;
  const job = await withTenant(tenantId, async (db) => {
    if (!(await one(db, "select 1 from tenant_use_cases where use_case = 'chief_of_staff' and enabled"))) throw new HTTPException(403, { message: "Your team isn't switched on for this business yet" });
    const tz = (await loadTenant(db, tenantId)).settings.timezone;
    const j = await one<{ id: string }>(db,
      `insert into cos_jobs (tenant_id, kind, title, brief, schedule, next_run_at, created_by) values (app_current_tenant(), $1, $2, $3, $4, $5, $6) returning id`,
      [b.kind, b.title ?? (b.kind === "research" ? b.brief.question!.slice(0, 100) : b.kind === "quote_from_notes" ? "Quote from your notes" : b.kind === "social_posts" ? "Posts from your photos" : b.kind === "hiring" ? `Find help: ${b.brief.need!.slice(0, 80)}` : COS_KINDS[b.kind].name), JSON.stringify(b.brief), schedule, nextRunAt(schedule, tz), actor.memberId]);
    await audit(db, { tenantId, actor: actor.audit, action: "cos.job_added", entity: "cos_job", entityId: j!.id, detail: { kind: b.kind, schedule } });
    return j!;
  });
  // A one-off question runs straight away; scheduled jobs wait for their time (or "Run now").
  if (schedule === "once") await enqueue("cos_run", { tenantId, jobId: job.id }, { jobKey: `cos:${job.id}`, maxAttempts: 1 });
  return c.json({ id: job.id });
});

admin.put("/businesses/:id/cos/jobs/:jobId", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const jobId = z.string().uuid().parse(c.req.param("jobId"));
  const b = await parse(c, z.object({ enabled: z.boolean().optional(), schedule: z.enum(["daily", "weekly", "monthly", "once"]).optional(), brief: cosJob.shape.brief.optional(), title: z.string().trim().min(2).max(120).optional() }));
  await withTenant(tenantId, async (db) => {
    const j = await one<{ schedule: string }>(db, "select schedule from cos_jobs where id = $1", [jobId]);
    if (!j) throw new HTTPException(404, { message: "Not found" });
    const tz = (await loadTenant(db, tenantId)).settings.timezone;
    const schedule = b.schedule ?? j.schedule;
    await db.query(
      `update cos_jobs set enabled = coalesce($2, enabled), schedule = $3, brief = coalesce($4::jsonb, brief), title = coalesce($5, title), next_run_at = $6 where id = $1`,
      [jobId, b.enabled ?? null, schedule, b.brief ? JSON.stringify(b.brief) : null, b.title ?? null, b.enabled === false ? null : nextRunAt(schedule, tz)]);
    await audit(db, { tenantId, actor: actor.audit, action: "cos.job_changed", entity: "cos_job", entityId: jobId, detail: { enabled: b.enabled, schedule } });
  });
  return c.json({ ok: true });
});

admin.delete("/businesses/:id/cos/jobs/:jobId", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const jobId = z.string().uuid().parse(c.req.param("jobId"));
  await withTenant(tenantId, async (db) => {
    const r = await db.query("delete from cos_jobs where id = $1", [jobId]);
    if (!r.rowCount) throw new HTTPException(404, { message: "Not found" });
    await audit(db, { tenantId, actor: actor.audit, action: "cos.job_removed", entity: "cos_job", entityId: jobId });
  });
  return c.json({ ok: true });
});

// Renewals and paperwork: the office manager reminds the owner in the morning update.
admin.get("/businesses/:id/cos/renewals", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  return c.json({ renewals: await withTenant(tenantId, (db) => many(db, "select id, name, to_char(due_on, 'YYYY-MM-DD') as due_on, notes from cos_renewals order by due_on")) });
});

admin.post("/businesses/:id/cos/renewals", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const b = await parse(c, z.object({ name: z.string().trim().min(2).max(120), dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), notes: z.string().trim().max(300).optional() }));
  const r = await withTenant(tenantId, async (db) => {
    const row = await one<{ id: string }>(db, "insert into cos_renewals (tenant_id, name, due_on, notes) values (app_current_tenant(), $1, $2, $3) returning id", [b.name, b.dueOn, b.notes || null]);
    await audit(db, { tenantId, actor: actor.audit, action: "cos.renewal_added", entity: "cos_renewal", entityId: row!.id });
    return row!;
  });
  return c.json(r);
});

admin.delete("/businesses/:id/cos/renewals/:rid", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const rid = z.string().uuid().parse(c.req.param("rid"));
  await withTenant(tenantId, async (db) => {
    const r = await db.query("delete from cos_renewals where id = $1", [rid]);
    if (!r.rowCount) throw new HTTPException(404, { message: "Not found" });
    await audit(db, { tenantId, actor: actor.audit, action: "cos.renewal_removed", entity: "cos_renewal", entityId: rid });
  });
  return c.json({ ok: true });
});

admin.post("/businesses/:id/cos/jobs/:jobId/run", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"), "manage");
  const jobId = z.string().uuid().parse(c.req.param("jobId"));
  const ok = await withTenant(tenantId, (db) => one(db, "select 1 from cos_jobs where id = $1", [jobId]));
  if (!ok) throw new HTTPException(404, { message: "Not found" });
  await enqueue("cos_run", { tenantId, jobId }, { jobKey: `cos:${jobId}`, maxAttempts: 1 });
  return c.json({ ok: true, message: "Started. The report will appear here in a minute or two." });
});

// ---------------------------------------------------------------- reports: counts only, no message text
admin.get("/businesses/:id/reports", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const weeks = Number(c.req.query("weeks") ?? 12) || 12;
  return c.json(await withTenant(tenantId, (db) => ownerReport(db, weeks)));
});

admin.get("/platform/reports", async (c) => {
  requireAdmin(c);
  const weeks = Number(c.req.query("weeks") ?? 12) || 12;
  return c.json(await platformReport(weeks));
});

// ---------------------------------------------------------------- watch mode: what WorkBot would have done with real messages
admin.get("/businesses/:id/observations", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const scope = await scopeOf(c, tenantId);
  const rows = await withTenant(tenantId, (db) => many(db,
    `select o.id, o.conversation_id, o.steps, o.reply, o.route, o.review, o.created_at,
            m.channel, m.received_at, coalesce(m.from_name, ct.name) as from_name, m.subject, left(m.body, 600) as body
     from observations o join messages m on m.id = o.message_id join conversations cv on cv.id = o.conversation_id
     join contacts ct on ct.id = cv.contact_id where ($1::uuid[] is null or cv.location_id = any($1)) order by o.created_at desc limit 30`, [scope]));
  return c.json({ observations: rows });
});

// ---------------------------------------------------------------- settings
admin.get("/businesses/:id/settings", async (c) => {
  const { tenantId, role } = tenantAccess(c, c.req.param("id"));
  const t = await withTenant(tenantId, (db) => one(db,
    "select name, pack, status, settings, exists(select 1 from tenant_use_cases where use_case = 'book_appointments' and enabled) as books from tenants where id = app_current_tenant()"));
  if (!t) throw notFound();
  return c.json({ name: t.name, pack: t.pack, status: t.status, settings: t.settings, books: t.books, canEdit: role === "admin" || role === "owner" });
});

// Quick rename from the Businesses list. Only the name changes; the short name (slug) stays as it is.
admin.put("/businesses/:id/name", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const body = await parse(c, z.object({ name: z.string().trim().min(1).max(120) }));
  await withTenant(tenantId, async (db) => {
    const old = await one<{ name: string }>(db, "select name from tenants where id = app_current_tenant() for update");
    if (!old) throw notFound();
    await db.query("update tenants set name = $1 where id = app_current_tenant()", [body.name]);
    await audit(db, { tenantId, actor: actor.audit, action: "tenant.renamed", entity: "tenant", entityId: tenantId, detail: { previousName: old.name } });
  });
  return c.json({ ok: true, name: body.name });
});

admin.put("/businesses/:id/settings", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const body = await parse(c, z.object({ name: z.string().trim().min(1).max(120).optional(), settings: tenantSettingsSchema }));
  const known = Object.keys(tenantSettingsSchema.shape);
  await withTenant(tenantId, async (db) => {
    const old = await one<{ name: string; settings: Record<string, unknown> }>(db, "select name, settings from tenants where id = app_current_tenant() for update");
    if (!old) throw notFound();
    // Keep settings the form doesn't manage (e.g. pinned agent versions); everything the form does manage is replaced.
    const kept = Object.fromEntries(Object.entries(old.settings).filter(([k]) => !known.includes(k)));
    // One list of services and prices: fold any price guide into the services and stop writing it.
    const { priceGuide, ...rest } = body.settings;
    const next = { ...kept, ...rest, services: mergeServicesAndPrices(rest.services, priceGuide) };
    await db.query("update tenants set settings = $1, name = $2 where id = app_current_tenant()", [next, body.name ?? old.name]);
    await audit(db, { tenantId, actor: actor.audit, action: "settings.updated", entity: "tenant", entityId: tenantId, detail: { previous: withoutExamples(old.settings), previousName: old.name } });
    // Supplier changes name only counts and ids: no supplier email or material text in the audit trail.
    const before = supplierCounts(old.settings), after = supplierCounts(next);
    if (before.suppliers !== after.suppliers || before.materialLines !== after.materialLines || JSON.stringify(old.settings.suppliers ?? []) !== JSON.stringify(next.suppliers ?? []) || JSON.stringify(old.settings.materials ?? {}) !== JSON.stringify(next.materials ?? {})) {
      await audit(db, { tenantId, actor: actor.audit, action: "settings.suppliers_updated", entity: "tenant", entityId: tenantId, detail: { suppliers: after.suppliers, materialLines: after.materialLines, supplierIds: after.ids } });
    }
  });
  return c.json({ ok: true });
});

// Set-up help: suggest services, hours, a price guide and areas from the business's website or Google Business Profile.
// Nothing is saved: the owner ticks what to keep in the form and presses Save.
const importing = new Set<string>();
admin.post("/businesses/:id/settings/suggest", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const body = await parse(c, z.discriminatedUnion("source", [
    z.object({ source: z.literal("website"), url: z.string().trim().min(4, "Paste your website address").max(500) }),
    z.object({ source: z.literal("google") }),
  ]));
  if (importing.has(tenantId)) throw new HTTPException(429, { message: "Still reading the last one. Give it a moment." });
  importing.add(tenantId);
  try {
    let suggestion;
    if (body.source === "website") suggestion = await suggestFromWebsite(body.url);
    else {
      suggestion = await withTenant(tenantId, async (db) => {
        const conn = await googleBusinessConnection(db);
        if (!conn) throw new ImportError("Connect your Google Business Profile first, under Connections.");
        const token = await googleBusinessToken(db, conn);
        const profile = await clients.googleBusiness.profile(token, (conn.config as any).location).catch(() => { throw new ImportError("Google didn't let us read your profile just now. Try again later."); });
        return suggestionFromGoogle(profile);
      });
    }
    await withTenant(tenantId, (db) => audit(db, { tenantId, actor: actor.audit, action: "settings.import_suggested", entity: "tenant", entityId: tenantId,
      detail: { source: body.source, services: suggestion.services.length, hours: !!suggestion.workingHours, priceGuide: suggestion.priceGuide.length, areas: suggestion.serviceArea.length } }));
    return c.json({ suggestion });
  } catch (e) {
    if (e instanceof ImportError) throw new HTTPException(422, { message: e.message });
    throw e;
  } finally { importing.delete(tenantId); }
});

/** Example replies are the business's own text: keep them out of the audit log. */
const withoutExamples = (settings: any) => {
  let out = settings;
  if (out?.replyStyle?.examples) out = { ...out, replyStyle: { ...out.replyStyle, examples: `${out.replyStyle.examples.length} example(s)` } };
  // Supplier emails and material lines stay out of the audit trail too (see supplierCounts).
  if (out?.suppliers || out?.materials) {
    const { suppliers: _s, materials: _m, ...rest } = out;
    const n = supplierCounts(out);
    out = { ...rest, suppliers: `${n.suppliers} supplier(s)`, materials: `${n.materialLines} line(s)` };
  }
  return out;
};
function supplierCounts(settings: any): { suppliers: number; materialLines: number; ids: string[] } {
  const sp: { id: string }[] = Array.isArray(settings?.suppliers) ? settings.suppliers : [];
  const lines = Object.values(settings?.materials ?? {}).reduce((n: number, l: any) => n + (Array.isArray(l) ? l.length : 0), 0);
  return { suppliers: sp.length, materialLines: lines as number, ids: sp.map((x) => x.id) };
}

// ---------------------------------------------------------------- use cases
admin.get("/businesses/:id/use-cases", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const rows = await withTenant(tenantId, (db) => many<{ use_case: string; enabled: boolean }>(db, "select use_case, enabled from tenant_use_cases"));
  return c.json({ useCases: USE_CASES.map((k) => ({ key: k, enabled: !!rows.find((r) => r.use_case === k)?.enabled })) });
});

admin.put("/businesses/:id/use-cases/:key", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const key = z.enum(USE_CASES).parse(c.req.param("key"));
  const { enabled } = await parse(c, z.object({ enabled: z.boolean() }));
  await withTenant(tenantId, async (db) => {
    await db.query(
      "insert into tenant_use_cases (tenant_id, use_case, enabled) values (app_current_tenant(), $1, $2) on conflict (tenant_id, use_case) do update set enabled = excluded.enabled",
      [key, enabled]);
    await audit(db, { tenantId, actor: actor.audit, action: "use_case.changed", entity: "use_case", entityId: key, detail: { enabled } });
  });
  return c.json({ key, enabled });
});

// ---------------------------------------------------------------- flows: each step's choices, and automation
admin.get("/businesses/:id/flows", async (c) => {
  const { tenantId, role } = tenantAccess(c, c.req.param("id"));
  const out = await withTenant(tenantId, async (db) => {
    const rows = await many<{ use_case: string; enabled: boolean; config: any }>(db, "select use_case, enabled, config from tenant_use_cases");
    const tenant = await loadTenant(db, tenantId);
    const n = await learnAfter(db);
    const kinds = [];
    for (const [key, info] of Object.entries(CATEGORIES)) {
      const a = await automationState(db, key);
      kinds.push({ key, ...info, streak: await unchangedStreak(db, key, Math.max(n, 1)), state: a?.state ?? null,
        sentAutomatically: (await one<{ n: number }>(db, "select count(*)::int as n from drafts where category = $1 and auto_sent", [key]))!.n });
    }
    const fb = rows.find((r) => r.use_case === "ask_feedback")?.config ?? {};
    return {
      useCases: Object.fromEntries(USE_CASES.map((k) => {
        const r = rows.find((x) => x.use_case === k);
        return [k, { enabled: !!r?.enabled, config: r?.config ?? {} }];
      })),
      learnAfter: n, spotCheckEvery: tenant.settings.spotCheckEvery ?? 3, kinds,
      defaults: { learnAfter: DEFAULT_LEARN_AFTER, chaseAfterDays: CHASE_AFTER_DAYS, feedbackAfterDays: FEEDBACK_AFTER_DAYS },
      feedbackPreview: feedbackWording(tenant, "Sam Taylor", fb.reviewLink),
      connected: (await many<{ kind: string }>(db, "select distinct kind from channel_connections where status = 'active'")).map((r) => r.kind),
      reply: { pack: tenant.pack, tone: tenant.settings.tone ?? "", signOff: tenant.settings.signOff ?? "", style: tenant.settings.replyStyle ?? {} },
      replyVia: tenant.settings.replyVia ?? {},
    };
  });
  return c.json({ ...out, canManage: role !== "staff" });
});

// Flows → "Try it": a pretend message through the real flow. Read-only: nothing is saved, held or sent.
const TRIES_PER_DAY = 30;
admin.post("/businesses/:id/flows/try", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const body = await parse(c, z.object({
    message: z.string().trim().min(3, "Type a pretend message first").max(2000),
    channel: z.enum(["email", "whatsapp"]).default("email"),
  }).strict());
  const used = await withTenant(tenantId, (db) => one<{ n: number }>(db, "select count(*)::int as n from audit_log where action = 'flow.tried' and at > now() - interval '1 day'"));
  if ((used?.n ?? 0) >= TRIES_PER_DAY) throw new HTTPException(429, { message: `That's ${TRIES_PER_DAY} tries today. Try again tomorrow.` });
  let result;
  try { result = await tryEnquiry(tenantId, body.message, body.channel); }
  catch (e) {
    console.error("try flow failed", e instanceof Error ? e.message : e);
    throw new HTTPException(502, { message: "The assistant couldn't finish this try. Check the Claude key on the Keys page, then try again." });
  }
  await withTenant(tenantId, (db) => audit(db, { tenantId, actor: actor.audit, action: "flow.tried", detail: { channel: body.channel } }));
  return c.json(result);
});

// Industry booking systems a business might already take bookings in. We send their booking page link.
const BOOKING_SYSTEMS = ["halaxy", "cliniko", "jane", "fresha", "timely", "setmore", "calendly", "acuity", "simplybook", "other"] as const;

const flowConfig = {
  answer_enquiries: z.object({ learnAfter: z.number().int().min(0).max(20) }).strict(),
  book_appointments: z.object({
    mode: z.enum(["owner", "link"]),
    system: z.enum(BOOKING_SYSTEMS),
    link: z.string().trim().max(500).url("The booking link should be a web address starting with https://").refine((u) => u.startsWith("https://"), "The booking link should start with https://"),
  }).partial().strict(),
  chase_quotes: z.object({ afterDays: z.number().int().min(1).max(30) }).strict(),
  ask_feedback: z.object({
    afterDays: z.number().int().min(0).max(13),
    reviewLink: z.string().trim().max(500).url("The review link should start with https://").refine((u) => u.startsWith("https://"), "The review link should start with https://").optional().or(z.literal("")),
  }).partial().strict(),
} as const;

admin.put("/businesses/:id/flows/:key", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const key = z.enum(USE_CASES).parse(c.req.param("key"));
  const body = await parse(c, z.object({ enabled: z.boolean().optional(), config: z.record(z.string(), z.unknown()).optional() }));
  const config = body.config ? flowConfig[key].parse(body.config) as Record<string, unknown> : undefined;
  await withTenant(tenantId, async (db) => {
    const old = await one<{ enabled: boolean; config: any }>(db, "select enabled, config from tenant_use_cases where use_case = $1", [key]);
    const enabled = body.enabled ?? old?.enabled ?? false;
    const next = config ? { ...(old?.config ?? {}), ...config } : old?.config ?? {};
    if (next.reviewLink === "") delete next.reviewLink; // cleared
    if (key === "book_appointments" && next.mode === "link" && !next.link) throw new HTTPException(400, { message: "Add your booking link first" });
    await db.query(
      `insert into tenant_use_cases (tenant_id, use_case, enabled, config) values (app_current_tenant(), $1, $2, $3)
       on conflict (tenant_id, use_case) do update set enabled = excluded.enabled, config = excluded.config`, [key, enabled, next]);
    await audit(db, { tenantId, actor: actor.audit, action: "use_case.changed", entity: "use_case", entityId: key, detail: { enabled, config: next } });
  });
  return c.json({ ok: true });
});

// Flows → Reply: tone of voice and the finer points of how replies sound, with example replies to copy.
admin.put("/businesses/:id/reply-style", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const body = await parse(c, z.object({
    tone: z.string().trim().min(1, "Describe the tone of voice").max(1000),
    style: replyStyleSchema,
  }).strict());
  const style = { ...body.style, examples: body.style.examples?.map(scrubExample).filter(Boolean) };
  if (!style.examples?.length) delete style.examples;
  if (!style.avoid) delete style.avoid;
  await withTenant(tenantId, async (db) => {
    const old = await one<{ settings: any }>(db, "select settings from tenants where id = app_current_tenant() for update");
    if (!old) throw notFound();
    await db.query("update tenants set settings = settings || $1::jsonb where id = app_current_tenant()", [{ tone: body.tone, replyStyle: style }]);
    // Example text stays out of the audit log; only what changed.
    await audit(db, { tenantId, actor: actor.audit, action: "reply_style.updated", entity: "tenant", entityId: tenantId,
      detail: { previousTone: old.settings.tone, preset: style.preset ?? null, examples: style.examples?.length ?? 0 } });
  });
  return c.json({ ok: true, style });
});

admin.put("/businesses/:id/automations/:category", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const category = z.enum(Object.keys(CATEGORIES) as [string, ...string[]]).parse(c.req.param("category"));
  const { on } = await parse(c, z.object({ on: z.boolean() }));
  const message = await answerOffer(tenantId, category, on, actor.memberId, actor.audit);
  return c.json({ ok: true, message });
});

// ---------------------------------------------------------------- connections (secrets are write-only)
admin.get("/businesses/:id/connections", async (c) => {
  const { tenantId, role } = tenantAccess(c, c.req.param("id"));
  const rows = await withTenant(tenantId, (db) => many(db,
    `select id, kind, external_id, label, status, last_error, config->>'grant' as account, (config->>'coexistence')::boolean as coexistence,
            coalesce((config->>'auto')::boolean, true) as auto, jsonb_array_length(coalesce(config->'types', '[]'::jsonb)) as types, created_at
     from channel_connections order by kind, created_at`));
  const t = await withTenant(tenantId, (db) => one<{ people: string | null }>(db, "select settings->>'whatsappPeople' as people from tenants where id = app_current_tenant()"));
  const connections = rows.map((r) => {
    const isHook = r.kind in HOOK_PATH;
    const { external_id, ...rest } = r;
    return {
      ...rest,
      // The webhook token is the URL, so it is only shown to people who can manage the business.
      url: isHook && role !== "staff" ? `${env.publicBaseUrl}/webhooks/${HOOK_PATH[r.kind as HookKind]}/${external_id}` : undefined,
      connectedAs: isHook ? undefined : external_id,
    };
  });
  // Integrations a platform admin has hidden aren't offered to the business. Admins still see them, marked.
  const shown = await integrationsFor(tenantId);
  const integrations = Object.fromEntries(INTEGRATION_IDS.map((i) => [i, { show: role === "admin" || shown[i], hiddenFromBusiness: !shown[i] }]));
  return c.json({ connections, whatsappPeople: t?.people === "everyone" ? "everyone" : "new_and_customers", whatsappSignupReady: !!(env.metaAppId && env.metaSignupConfigId), jobberReady: env.jobberReady, microsoftReady: env.microsoftReady, integrations,
    googleBusinessReady: env.googleBusinessReady,
    accountingReady: { xero: env.accountingReady("xero"), freeagent: env.accountingReady("freeagent"), quickbooks: env.accountingReady("quickbooks") } });
});

admin.get("/businesses/:id/connections/whatsapp-link", (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"), "manage");
  // The page that asked (the Connections screen) is where the connect page sends the person back to afterwards.
  return c.json({ url: whatsappConnectLink(tenantId, c.req.query("return")) });
});

/** On a sole trader's one WhatsApp number: answer only new people and existing customers (default), or everyone. */
admin.put("/businesses/:id/whatsapp-people", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const { people } = await parse(c, z.object({ people: z.enum(["new_and_customers", "everyone"]) }));
  await withTenant(tenantId, async (db) => {
    await db.query("update tenants set settings = settings || $1::jsonb where id = app_current_tenant()", [{ whatsappPeople: people }]);
    await audit(db, { tenantId, actor: actor.audit, action: "whatsapp_people.changed", entity: "tenant", entityId: tenantId, detail: { people } });
  });
  return c.json({ ok: true });
});

admin.get("/businesses/:id/connections/google-link", (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"), "manage");
  return c.json({ url: googleConnectLink(tenantId) });
});

admin.post("/businesses/:id/connections/whatsapp", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const { phoneNumberId, wabaId, accessToken } = await parse(c, z.object({
    phoneNumberId: z.string().trim().regex(/^\d{5,30}$/, "The Phone number ID is a long number from Meta, with no + or spaces"),
    wabaId: z.string().trim().regex(/^\d{5,30}$/, "The WhatsApp Business Account ID is a long number from Meta, with no + or spaces"),
    accessToken: z.string().trim().min(10).max(2000),
  }));
  // Ask Meta before saving: a phone number or the account ID pasted here would otherwise connect and then silently get nothing.
  let display: string | undefined;
  try {
    display = (await clients.whatsapp.numberInfo({ phoneNumberId, accessToken })).displayPhone;
  } catch (e: any) {
    console.warn("WhatsApp connect check failed:", String(e?.message ?? e).slice(0, 200));
  }
  if (!display) throw new HTTPException(400, { message: "Meta doesn't know that as a Phone number ID for this token. In Meta, open WhatsApp → API Setup and copy the \"Phone number ID\" shown under the number (not the phone number or the account ID), and check the token is for the same app." });
  // Meta only sends a number's messages to apps its WhatsApp account is subscribed to; new test accounts often aren't.
  try {
    await clients.whatsapp.subscribeApp(wabaId, accessToken);
  } catch (e: any) {
    console.warn("WhatsApp subscribe failed:", String(e?.message ?? e).slice(0, 200));
    throw new HTTPException(400, { message: "Meta wouldn't link that WhatsApp Business Account to the app, so messages wouldn't arrive. In Meta, WhatsApp → API Setup: copy the \"WhatsApp Business Account ID\", and check the token has whatsapp_business_management and is for the same app." });
  }
  let tokenWarning: string | undefined;
  try {
    ({ tokenWarning } = await connectWhatsApp(tenantId, phoneNumberId, accessToken, actor.audit, display));
  } catch (e: any) {
    if (/row-level security|duplicate key/.test(String(e?.message))) throw new HTTPException(409, { message: "That number is already connected to a business" });
    throw e;
  }
  return c.json({ ok: true, display, tokenWarning });
});

admin.post("/businesses/:id/connections/webhook", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const { kind, label } = await parse(c, z.object({ kind: z.enum(["web_form", "checkatrade_webhook", "sms_relay"]), label: z.string().trim().max(100).optional() }));
  const url = await addWebhook(tenantId, kind, label, actor.audit);
  return c.json({ url }, 201);
});

// ---- other platforms: booking systems (Cliniko, Halaxy, Calendly) and job / candidate systems (Jobber, Workable)
const systemSays = (e: unknown) => { if (e instanceof BookingSystemError) throw new HTTPException(400, { message: e.message }); throw e; };
const optId = z.string().trim().max(200).optional().transform((v) => v || undefined);
/** A hidden integration can't be connected by the business (platform admins can, to try it out). */
async function mustBeShown(role: string, tenantId: string, id: IntegrationId) {
  if (role === "admin") return;
  if (!(await integrationsFor(tenantId))[id]) throw new HTTPException(403, { message: "That integration isn't available yet." });
}

admin.post("/businesses/:id/connections/booking", async (c) => {
  const { tenantId, actor, role } = tenantAccess(c, c.req.param("id"), "manage");
  const b = await parse(c, z.object({
    kind: z.enum(BOOKING_KINDS as [string, ...string[]]),
    apiKey: optId, token: optId, clientId: optId, clientSecret: optId, region: z.enum(["eu", "au"]).optional(),
    businessId: optId, practitionerId: optId, organizationId: optId, practitionerRoleId: optId, chargeItemDefinitionId: optId,
  }));
  await mustBeShown(role, tenantId, b.kind as IntegrationId);
  const creds: Record<string, string> = b.kind === "cliniko" ? { apiKey: b.apiKey ?? "" }
    : b.kind === "calendly" ? { token: b.token ?? "" }
    : { clientId: b.clientId ?? "", clientSecret: b.clientSecret ?? "", region: b.region ?? "eu" };
  try {
    const r = await connectBookingSystem(tenantId, b.kind as any, creds,
      { businessId: b.businessId, practitionerId: b.practitionerId, organizationId: b.organizationId, practitionerRoleId: b.practitionerRoleId, chargeItemDefinitionId: b.chargeItemDefinitionId },
      actor.audit);
    return c.json(r, 201);
  } catch (e: any) {
    if (/row-level security|duplicate key/.test(String(e?.message))) throw new HTTPException(409, { message: "That account is already connected to another business" });
    return systemSays(e);
  }
});

admin.post("/businesses/:id/connections/workable", async (c) => {
  const { tenantId, actor, role } = tenantAccess(c, c.req.param("id"), "manage");
  await mustBeShown(role, tenantId, "workable");
  const b = await parse(c, z.object({ subdomain: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{1,63}$/, "The account name is the part before .workable.com"),
    token: z.string().trim().min(10).max(2000), jobShortcode: optId }));
  try {
    return c.json(await connectWorkable(tenantId, { subdomain: b.subdomain, token: b.token }, b.jobShortcode, actor.audit), 201);
  } catch (e: any) {
    if (/row-level security|duplicate key/.test(String(e?.message))) throw new HTTPException(409, { message: "That Workable job is already connected to another business" });
    return systemSays(e);
  }
});

admin.post("/businesses/:id/connections/facebook", async (c) => {
  const { tenantId, actor, role } = tenantAccess(c, c.req.param("id"), "manage");
  const b = await parse(c, z.object({ pageId: z.string().trim().regex(/^\d{5,30}$/, "The Page ID is a long number"), pageToken: z.string().trim().min(10).max(2000), instagram: z.boolean().default(false) }));
  await mustBeShown(role, tenantId, "facebook");
  if (b.instagram) await mustBeShown(role, tenantId, "instagram");
  try {
    return c.json(await connectFacebookPage(tenantId, b.pageId, b.pageToken, b.instagram, actor.audit), 201);
  } catch (e: any) {
    if (e instanceof SocialConnectError) throw new HTTPException(400, { message: e.message });
    if (/row-level security|duplicate key/.test(String(e?.message))) throw new HTTPException(409, { message: "That Page is already connected to another business" });
    throw e;
  }
});

admin.get("/businesses/:id/connections/microsoft-link", async (c) => {
  const { tenantId, role } = tenantAccess(c, c.req.param("id"), "manage");
  await mustBeShown(role, tenantId, "outlook");
  if (!env.microsoftReady) throw new HTTPException(503, { message: "Outlook isn't set up on the platform yet (it needs a Microsoft app registration)." });
  return c.json({ url: microsoftConnectLink(tenantId) });
});

admin.get("/businesses/:id/connections/google-business-link", async (c) => {
  const { tenantId, role } = tenantAccess(c, c.req.param("id"), "manage");
  await mustBeShown(role, tenantId, "google_business");
  if (!env.googleBusinessReady) throw new HTTPException(503, { message: "Google Business Profile isn't set up on the platform yet (Google has to approve us first)." });
  return c.json({ url: googleBusinessConnectLink(tenantId) });
});

admin.get("/businesses/:id/connections/accounting-link/:kind{xero|freeagent|quickbooks}", async (c) => {
  const { tenantId, role } = tenantAccess(c, c.req.param("id"), "manage");
  const kind = c.req.param("kind") as AccountingKind;
  await mustBeShown(role, tenantId, kind);
  if (!env.accountingReady(kind)) throw new HTTPException(503, { message: `${ACCOUNTING_NAMES[kind]} isn't set up on the platform yet (it needs a developer app).` });
  return c.json({ url: accountingConnectLink(tenantId, kind) });
});

admin.get("/businesses/:id/connections/jobber-link", async (c) => {
  const { tenantId, role } = tenantAccess(c, c.req.param("id"), "manage");
  await mustBeShown(role, tenantId, "jobber");
  if (!env.jobberReady) throw new HTTPException(503, { message: "Jobber isn't set up on the platform yet (it needs a Jobber developer app)." });
  return c.json({ url: jobberConnectLink(tenantId) });
});

/** Jobber: add every new enquiry automatically, or only when someone taps "Add to Jobber". */
admin.put("/businesses/:id/connections/:connId/auto", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const id = uuid(c.req.param("connId"));
  const { on } = await parse(c, z.object({ on: z.boolean() }));
  const row = await withTenant(tenantId, async (db) => {
    const r = await one(db, "update channel_connections set config = config || $2::jsonb where id = $1 and kind = 'jobber' returning id", [id, { auto: on }]);
    if (r) await audit(db, { tenantId, actor: actor.audit, action: "connection.auto_changed", entity: "connection", entityId: id, detail: { on } });
    return r;
  });
  if (!row) throw notFound();
  return c.json({ ok: true });
});

/** The job systems this conversation's person can be added to, and whether they already are. */
admin.get("/businesses/:id/conversations/:convId/push", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const convId = uuid(c.req.param("convId"));
  const rows = await withTenant(tenantId, (db) => many(db,
    `select k.id, k.kind, k.label,
            exists (select 1 from external_records r where r.connection_id = k.id and (
              (k.kind = 'jobber' and r.entity = 'conversation' and r.entity_id = $1) or
              (k.kind = 'workable' and r.entity = 'contact' and r.entity_id = (select contact_id from conversations where id = $1)))) as added
     from channel_connections k where k.kind = any($2) and k.status = 'active' order by k.kind`, [convId, LEAD_KINDS]));
  return c.json({ systems: rows });
});

admin.post("/businesses/:id/conversations/:convId/push/:connId", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"));
  const convId = uuid(c.req.param("convId"));
  const connId = uuid(c.req.param("connId"));
  let r;
  try {
    r = await withTenant(tenantId, (db) => pushLead(db, connId, convId, actor.audit));
  } catch (e) { return systemSays(e); }
  if (r.problem) throw new HTTPException(400, { message: r.problem });
  return c.json(r);
});

// ---------------------------------------------------------------- goals, and who wrote what was sent
admin.get("/businesses/:id/goals", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const all = c.req.query("all") === "1";
  return c.json(await withTenant(tenantId, async (db) => {
    const tz = (await loadTenant(db, tenantId)).settings.timezone;
    return {
      kinds: Object.entries(GOAL_KINDS).map(([id, k]) => ({ id, ...k })),
      goals: await goalsWithProgress(db, tz, all),
      authorship: await authorshipSummary(db, 30),
    };
  }));
});

const goalBody = z.object({
  title: z.string().trim().min(1).max(120),
  target: z.number().min(0).max(1e9),
  job_value: z.number().min(0).max(1e7).nullable().optional(),
  manual_value: z.number().min(-1e9).max(1e9).nullable().optional(),
  due_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

admin.post("/businesses/:id/goals", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const b = await parse(c, goalBody.extend({ kind: z.enum(Object.keys(GOAL_KINDS) as [GoalKind, ...GoalKind[]]) }));
  const id = await withTenant(tenantId, async (db) => {
    if ((await one<{ n: number }>(db, "select count(*)::int as n from goals where status <> 'archived'"))!.n >= 12) throw new HTTPException(400, { message: "Twelve goals at a time is plenty. Archive one first." });
    return saveGoal(db, tenantId, actor, null, b, (await loadTenant(db, tenantId)).settings.timezone);
  });
  return c.json({ id }, 201);
});

admin.put("/businesses/:id/goals/:goalId", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const goalId = uuid(c.req.param("goalId"));
  const b = await parse(c, goalBody.partial().extend({ status: z.enum(["active", "achieved", "archived"]).optional() }));
  const ok = await withTenant(tenantId, async (db) => saveGoal(db, tenantId, actor, goalId, b as any, (await loadTenant(db, tenantId)).settings.timezone));
  if (!ok) throw notFound();
  return c.json({ ok: true });
});

admin.get("/businesses/:id/authorship", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const days = Math.min(365, Math.max(1, Number(c.req.query("days")) || 30));
  return c.json(await withTenant(tenantId, (db) => authorshipSummary(db, days)));
});

/** WorkBot's draft and what was actually sent, for a reply a person edited. Shown to the business only. */
admin.get("/businesses/:id/drafts/:draftId/changes", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const draftId = uuid(c.req.param("draftId"));
  const d = await withTenant(tenantId, (db) => one<{ original_body: string | null; body: string | null; written_by: string }>(db,
    "select original_body, body, written_by from drafts where id = $1", [draftId]));
  if (!d) throw notFound();
  return c.json({ writtenBy: d.written_by, original: d.original_body, sent: d.body, changed: !!d.original_body && !!d.body && d.original_body !== d.body });
});

admin.post("/businesses/:id/connections/:connId/disable", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const id = uuid(c.req.param("connId"));
  const row = await withTenant(tenantId, async (db) => {
    const r = await one<{ kind: string }>(db, "update channel_connections set status = 'disconnected' where id = $1 returning kind", [id]);
    if (r) await audit(db, { tenantId, actor: actor.audit, action: "connection.disabled", entity: "connection", entityId: id, detail: { kind: r.kind } });
    return r;
  });
  if (!row) throw notFound();
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- people
const memberFields = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().optional(),
  role: z.enum(["owner", "staff"]),
  whatsapp: z.string().trim().min(6).max(30).optional(),
  isApprover: z.boolean().default(true),
  /** Which locations this person works at. Left out: the business's default location (new people) or unchanged (edits). */
  locationIds: z.array(z.string().uuid()).min(1, "Pick at least one location").max(50).optional(),
});

admin.get("/businesses/:id/members", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const members = await withTenant(tenantId, (db) => many(db,
    `select id, name, email, role, whatsapp_phone as whatsapp, is_approver as "isApprover", (user_id is not null) as "hasLoggedIn",
       array(select location_id from tenant_members x where x.id = tenant_members.id union select location_id from member_locations ml where ml.member_id = tenant_members.id) as "locationIds"
     from tenant_members order by created_at`));
  return c.json({ members });
});

admin.post("/businesses/:id/members", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const m = await parse(c, memberFields);
  const phone = m.whatsapp ? normalisePhone(m.whatsapp) : undefined;
  const email = normaliseEmail(m.email);
  const id = await withTenant(tenantId, async (db) => {
    if (email && await one(db, "select 1 from tenant_members where lower(email) = $1", [email])) throw new HTTPException(409, { message: "Someone with that email is already in this business" });
    const row = await one<{ id: string }>(db,
      "insert into tenant_members (tenant_id, name, email, role, whatsapp_phone, is_approver) values (app_current_tenant(), $1, $2, $3, $4, $5) returning id",
      [m.name, email ?? null, m.role, phone ?? null, m.isApprover]);
    await audit(db, { tenantId, actor: actor.audit, action: "member.added", entity: "member", entityId: row!.id, detail: { role: m.role } });
    if (m.locationIds) await setMemberLocations(db, tenantId, actor.audit, row!.id, m.locationIds).catch((e) => { throw new HTTPException(400, { message: e.message }); });
    return row!.id;
  });
  if (email && m.role === "owner") await linkReferral(email, tenantId);   // a referred sign-up, set up by hand
  return c.json({ id }, 201);
});

admin.put("/businesses/:id/members/:memberId", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const memberId = uuid(c.req.param("memberId"));
  const m = await parse(c, memberFields);
  const phone = m.whatsapp ? normalisePhone(m.whatsapp) : undefined;
  await withTenant(tenantId, async (db) => {
    const cur = await one<{ role: string }>(db, "select role from tenant_members where id = $1 for update", [memberId]);
    if (!cur) throw notFound();
    if (cur.role === "owner" && m.role !== "owner") await assertAnotherOwner(db, memberId);
    await db.query("update tenant_members set name = $2, email = $3, role = $4, whatsapp_phone = $5, is_approver = $6 where id = $1",
      [memberId, m.name, normaliseEmail(m.email) ?? null, m.role, phone ?? null, m.isApprover]);
    await audit(db, { tenantId, actor: actor.audit, action: "member.updated", entity: "member", entityId: memberId, detail: { role: m.role } });
    if (m.locationIds) await setMemberLocations(db, tenantId, actor.audit, memberId, m.locationIds).catch((e) => { throw new HTTPException(400, { message: e.message }); });
  });
  return c.json({ ok: true });
});

admin.delete("/businesses/:id/members/:memberId", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const memberId = uuid(c.req.param("memberId"));
  await withTenant(tenantId, async (db) => {
    const cur = await one<{ role: string }>(db, "select role from tenant_members where id = $1 for update", [memberId]);
    if (!cur) throw notFound();
    if (cur.role === "owner") await assertAnotherOwner(db, memberId);
    await db.query("delete from tenant_members where id = $1", [memberId]);
    await audit(db, { tenantId, actor: actor.audit, action: "member.removed", entity: "member", entityId: memberId });
  });
  return c.json({ ok: true });
});

async function assertAnotherOwner(db: Parameters<Parameters<typeof withTenant>[1]>[0], exceptId: string) {
  if (!await one(db, "select 1 from tenant_members where role = 'owner' and id <> $1", [exceptId])) {
    throw new HTTPException(409, { message: "A business needs at least one owner" });
  }
}

// ---------------------------------------------------------------- locations
// Staff see their own location(s) (or all, if the business has chosen that); owners and the team see all.
admin.get("/businesses/:id/locations", async (c) => {
  const { tenantId, role } = tenantAccess(c, c.req.param("id"));
  const scope = await scopeOf(c, tenantId);
  const out = await withTenant(tenantId, async (db) => {
    const all = await listLocations(db);
    const used = await many<{ location_id: string; n: number }>(db,
      "select location_id, count(*)::int as n from conversations where (created_at at time zone coalesce((select nullif(settings->>'timezone', '') from tenants where id = app_current_tenant()), 'Europe/London')) >= date_trunc('month', now() at time zone coalesce((select nullif(settings->>'timezone', '') from tenants where id = app_current_tenant()), 'Europe/London')) group by 1");
    const n = new Map(used.map((u) => [u.location_id, u.n]));
    return { locations: all.filter((l) => !scope || scope.includes(l.id)).map((l) => ({ ...l, enquiriesThisMonth: n.get(l.id) ?? 0 })), staffVisibility: await staffVisibility(db) };
  });
  return c.json({ ...out, canEdit: role === "admin" || role === "owner" });
});

admin.put("/businesses/:id/locations/:locId/settings", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const body = await c.req.json().catch(() => { throw new HTTPException(400, { message: "Send a JSON body" }); });
  const loc = await withTenant(tenantId, (db) => updateLocationSettings(db, tenantId, actor.audit, uuid(c.req.param("locId")), body).catch((e) => {
    if (e instanceof ZodError) throw e;
    throw notFound();
  }));
  return c.json({ location: loc });
});

admin.put("/businesses/:id/locations/:locId/cap", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const { cap } = await parse(c, z.object({ cap: monthlyCapSchema }));
  await withTenant(tenantId, (db) => setLocationCap(db, tenantId, actor.audit, uuid(c.req.param("locId")), cap).catch((e) => { if (e instanceof ZodError) throw e; throw notFound(); }));
  return c.json({ ok: true });
});

// Platform admins only: whether staff see just their own location or all of them.
admin.put("/businesses/:id/staff-visibility", async (c) => {
  const a = requireAdmin(c);
  const id = uuid(c.req.param("id"));
  const { value } = await parse(c, z.object({ value: z.enum(["own_location", "all_locations"]) }));
  const ok = await withAdmin(async (db) => {
    const r = await db.query("update tenants set staff_visibility = $1 where id = $2", [value, id]);
    if (!r.rowCount) return false;
    await audit(db, { tenantId: id, actor: `admin:${a.email}`, action: "business.staff_visibility_changed", entity: "tenant", entityId: id, detail: { value } });
    return true;
  });
  if (!ok) throw notFound();
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- inbox
admin.get("/businesses/:id/conversations", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const waiting = c.req.query("waiting") === "1";
  const scope = await scopeOf(c, tenantId);
  const rows = await withTenant(tenantId, (db) => many(db,
    `select v.id, v.status, ct.name, greatest(v.last_inbound_at, v.created_at) as last_activity_at,
       (select left(m.body, 300) from messages m where m.conversation_id = v.id order by m.received_at desc limit 1) as preview,
       (select count(*)::int from drafts d where d.conversation_id = v.id and d.status = 'pending_approval') as drafts_waiting,
       exists (select 1 from drafts d where d.conversation_id = v.id and d.status = 'pending_approval' and d.needs_attention) as needs_attention,
       v.location_id, l.name as location_name, v.over_cap
     from conversations v join contacts ct on ct.id = v.contact_id join locations l on l.id = v.location_id
     where ($1::boolean is false or exists (select 1 from drafts d where d.conversation_id = v.id and d.status = 'pending_approval'))
       and ($3::uuid[] is null or v.location_id = any($3))
     order by greatest(v.last_inbound_at, v.created_at) desc limit $2`, [waiting, limitOf(c, 50, 100), scope]));
  const needsYou = await withTenant(tenantId, (db) => one<{ n: number }>(db,
    "select count(distinct d.conversation_id)::int as n from drafts d join conversations v on v.id = d.conversation_id where d.status = 'pending_approval' and ($1::uuid[] is null or v.location_id = any($1))", [scope]));
  return c.json({ conversations: rows, needsYou: needsYou!.n });
});

admin.get("/businesses/:id/conversations/:convId", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const convId = uuid(c.req.param("convId"));
  const out = await withTenant(tenantId, async (db) => {
    const conv = await one(db,
      `select v.id, v.status, v.quoted_at, v.chased_at, v.completed_at, v.feedback_asked_at, ct.name, ct.ignored_at, v.over_cap,
         (select l.name from locations l where l.id = v.location_id) as location_name,
         (select max(h.end_at) from holds h where h.conversation_id = v.id and h.status = 'confirmed') as booked_until
       from conversations v join contacts ct on ct.id = v.contact_id where v.id = $1`, [convId]);
    if (!conv) return undefined;
    return {
      conversation: { ...conv, set_aside: await isSetAside(db, convId) },
      messages: await many(db,
        `select m.id, m.direction, m.channel, m.subject, m.body, m.from_name, m.data_tags, m.received_at, m.authorship, m.edit_ratio, m.draft_id,
           (select name from tenant_members tm where tm.id = m.approved_by) as approved_by_name,
           exists (select 1 from outbox o join drafts d on d.id = o.draft_id where o.provider_message_id = m.channel_message_id and d.auto_sent) as auto_sent
         from messages m where m.conversation_id = $1 order by m.received_at`, [convId]),
      drafts: await many(db,
        `select id, kind, category, auto_sent, reply_route, body, original_body, (body <> original_body) as edited, review, needs_attention, attention_reason, status, reject_reason, created_at, decided_at,
           (select o.error from outbox o where o.draft_id = drafts.id) as send_error
         from drafts where conversation_id = $1 order by created_at`, [convId])
        .then((rows) => rows.map((d: any) => ({ ...d, problem: d.status === "failed" ? explainSendError(d.send_error, d.reply_route) : undefined }))),
      lead: (await one(db, "select job_ref, job_url, suggestion, suggestion_reason, decision, decided_at, details_added_at from checkatrade_leads where conversation_id = $1 order by created_at desc limit 1", [convId])) ?? null,
      contact: await one(db,
        `select (select value from contact_identities i where i.contact_id = v.contact_id and kind = 'email' limit 1) as email,
                (select value from contact_identities i where i.contact_id = v.contact_id and kind = 'phone' limit 1) as phone
         from conversations v where v.id = $1`, [convId]),
    };
  });
  if (!out) throw notFound();
  return c.json(out);
});

// One job's audit trail: who did what, in order, with the agent and rule behind each step. No message text.
admin.get("/businesses/:id/conversations/:convId/trail", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const convId = uuid(c.req.param("convId"));
  const items = await withTenant(tenantId, async (db) => {
    if (!await one(db, "select 1 from conversations where id = $1", [convId])) return undefined;
    const tz = (await one<{ tz: string }>(db, "select coalesce(settings->>'timezone', 'Europe/London') as tz from tenants where id = app_current_tenant()"))?.tz ?? "Europe/London";
    return trail(db, tz, convId);
  });
  if (!items) throw notFound();
  return c.json({ items });
});

// The owner writes their own reply. First what would happen (route, who, why not), then the send itself.
admin.get("/businesses/:id/conversations/:convId/reply", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const p = await replyPlan(tenantId, uuid(c.req.param("convId")));
  if (!p) throw notFound();
  return c.json(p);
});
admin.post("/businesses/:id/conversations/:convId/reply", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"));
  const { body } = await parse(c, z.object({ body: z.string().trim().min(1, "Write something first").max(4000) }));
  const r = await sendOwnerReply(tenantId, actor, uuid(c.req.param("convId")), body);
  if (!r.ok) throw r.notFound ? notFound() : new HTTPException(409, { message: r.reason });
  return c.json({ ok: true, route: r.plan.route, customer: r.plan.customer });
});

// "Ignore this person": a personal chat, not a customer. Drops what's waiting, forgets their message text.
admin.post("/businesses/:id/conversations/:convId/ignore", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"));
  if (!(await ignorePerson(tenantId, uuid(c.req.param("convId")), actor.audit))) throw notFound();
  return c.json({ ok: true });
});

// A message WorkBot set aside as spam or a personal chat: remove it for good, or say it is a customer after all.
admin.post("/businesses/:id/conversations/:convId/remove-set-aside", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const r = await removeSetAside(tenantId, uuid(c.req.param("convId")), actor.audit);
  if (r === "not_found") throw notFound();
  if (r === "not_set_aside") throw new HTTPException(409, { message: "Only a message that was set aside can be removed." });
  return c.json({ ok: true });
});
admin.post("/businesses/:id/conversations/:convId/set-aside-is-customer", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const r = await markSetAsideAsCustomer(tenantId, uuid(c.req.param("convId")), actor.audit);
  if (r === "not_found") throw notFound();
  if (r === "not_set_aside") throw new HTTPException(409, { message: "That message was not set aside." });
  return c.json({ ok: true });
});

admin.post("/businesses/:id/conversations/:convId/unignore", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"));
  if (!(await stopIgnoring(tenantId, uuid(c.req.param("convId")), actor.audit))) throw notFound();
  return c.json({ ok: true });
});

admin.post("/businesses/:id/conversations/:convId/quote", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"));
  const convId = uuid(c.req.param("convId"));
  const { sent } = await parse(c, z.object({ sent: z.boolean() }));
  const found = await withTenant(tenantId, async (db) => {
    const r = await db.query(
      sent ? "update conversations set quoted_at = now(), chased_at = null where id = $1" : "update conversations set quoted_at = null, chased_at = null where id = $1", [convId]);
    if (!r.rowCount) return false;
    await audit(db, { tenantId, actor: actor.audit, action: sent ? "quote.marked_sent" : "quote.unmarked", entity: "conversation", entityId: convId });
    return true;
  });
  if (!found) throw notFound();
  return c.json({ ok: true });
});

// The owner says the job is done (for work not booked through the calendar): feedback can be asked for.
admin.post("/businesses/:id/conversations/:convId/done", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"));
  const convId = uuid(c.req.param("convId"));
  const { done } = await parse(c, z.object({ done: z.boolean() }));
  const found = await withTenant(tenantId, async (db) => {
    const r = await db.query(done ? "update conversations set completed_at = now() where id = $1" : "update conversations set completed_at = null where id = $1", [convId]);
    if (!r.rowCount) return false;
    await audit(db, { tenantId, actor: actor.audit, action: done ? "job.marked_done" : "job.unmarked_done", entity: "conversation", entityId: convId });
    return true;
  });
  if (!found) throw notFound();
  return c.json({ ok: true });
});

// "Job done" offers to make a day a quote day (tomorrow, unless the owner picks one). Adds it to settings.quoteDays.dates once.
admin.post("/businesses/:id/quote-days/add-date", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const { date } = await parse(c, z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-01-03").optional() }));
  const out = await withTenant(tenantId, async (db) => {
    const t = await loadTenant(db, tenantId);
    const tz = t.settings.timezone;
    const day = date ?? addDaysLocal(utcToLocal(new Date(), tz).slice(0, 10), 1);
    const current = t.settings.quoteDays ?? {};
    if (current.dates?.includes(day)) return { date: day, added: false };
    const next = { ...current, dates: [...(current.dates ?? []), day].sort() };
    if (!tenantSettingsSchema.shape.quoteDays.safeParse(next).success) throw new HTTPException(400, { message: "That isn't a date we can add as a quote day." });
    await db.query("update tenants set settings = jsonb_set(settings, '{quoteDays}', $1::jsonb) where id = app_current_tenant()", [JSON.stringify(next)]);
    await audit(db, { tenantId, actor: actor.audit, action: "quote_days.date_added", entity: "tenant", entityId: tenantId, detail: { date: day } });
    return { date: day, added: true };
  });
  return c.json({ ok: true, ...out });
});

// The customer's phone or email, once "I'm interested" shows them in Checkatrade. Replies can then go direct.
admin.post("/businesses/:id/conversations/:convId/contact-details", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"));
  const convId = uuid(c.req.param("convId"));
  const body = await parse(c, z.object({
    email: z.string().trim().toLowerCase().email("That email address doesn't look right").max(200).optional().or(z.literal("")),
    phone: z.string().trim().regex(/^[+\d][\d\s-]{8,18}$/, "That phone number doesn't look right").optional().or(z.literal("")),
  }));
  const r = await addContactDetails(tenantId, convId, { email: body.email || undefined, phone: body.phone || undefined }, actor.audit);
  if (r.ok) return c.json({ ok: true, added: r.added });
  if (r.reason === "not_found") throw notFound();
  return c.json({ ok: false, error: r.reason === "nothing_found" ? "Add a phone number or an email address." : "That phone number or email already belongs to a different customer." }, 400);
});

function decisionResponse(c: Context, r: DecisionResult) {
  if (r.ok) return c.json({ ok: true, automation: r.automation ?? null });
  if (r.reason === "not_found") throw notFound();
  return c.json({ ok: false, error: `This reply is already ${(r.status ?? "dealt with").replace("_", " ")}.`, status: r.status }, 409);
}

admin.post("/businesses/:id/drafts/:draftId/approve", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"));
  return decisionResponse(c, await approveDraft(tenantId, actor, uuid(c.req.param("draftId"))));
});
admin.post("/businesses/:id/drafts/:draftId/retry", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"));
  const r = await retryFailedDraft(tenantId, actor, uuid(c.req.param("draftId")));
  if (r.ok) return c.json({ ok: true });
  if (r.reason === "not_found") throw notFound();
  return c.json({ ok: false, error: r.message }, 409);
});
// Put a failed reply away because it's been dealt with another way. Clears the warning; nothing is sent.
admin.post("/businesses/:id/drafts/:draftId/dismiss", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"));
  return decisionResponse(c, await dismissFailedSend(tenantId, actor, uuid(c.req.param("draftId"))));
});
admin.post("/businesses/:id/drafts/:draftId/reject", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"));
  return decisionResponse(c, await rejectDraft(tenantId, actor, uuid(c.req.param("draftId"))));
});
admin.post("/businesses/:id/drafts/:draftId/reject-reason", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"));
  const { reason } = await parse(c, z.object({ reason: z.enum(REJECT_REASONS) }));
  if (!(await setRejectReason(tenantId, actor, uuid(c.req.param("draftId")), reason))) throw notFound();
  return c.json({ ok: true });
});
admin.post("/businesses/:id/drafts/:draftId/edit", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"));
  const { body } = await parse(c, z.object({ body: z.string().trim().min(1, "The reply can't be empty").max(4000) }));
  return decisionResponse(c, await editAndApproveDraft(tenantId, actor, uuid(c.req.param("draftId")), body));
});

// ---------------------------------------------------------------- bookings
admin.get("/businesses/:id/bookings", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const scope = await scopeOf(c, tenantId);
  const rows = await withTenant(tenantId, (db) => many(db,
    `select h.id, h.service, h.start_at, h.end_at, h.status, h.expires_at, h.conversation_id, ct.name as customer
     from holds h left join contacts ct on ct.id = h.contact_id
     where (h.status in ('held', 'confirmed') or h.start_at > now() - interval '30 days') and ($1::uuid[] is null or h.location_id = any($1))
     order by h.start_at desc limit 200`, [scope]));
  return c.json({ bookings: rows });
});

admin.post("/businesses/:id/bookings/:holdId/cancel", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"));
  const holdId = uuid(c.req.param("holdId"));
  const result = await withTenant(tenantId, async (db) => {
    const h = await one<{ status: string }>(db, "select status from holds where id = $1 for update", [holdId]);
    if (!h) return "missing" as const;
    if (!["held", "confirmed"].includes(h.status)) return "done" as const;
    await releaseHold(db, holdId, h.status === "held" ? "released" : "cancelled");
    await audit(db, { tenantId, actor: actor.audit, action: "booking.cancelled", entity: "hold", entityId: holdId, detail: { was: h.status } });
    return "ok" as const;
  });
  if (result === "missing") throw notFound();
  if (result === "done") throw new HTTPException(409, { message: "That time is already released" });
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- activity
admin.get("/businesses/:id/runs", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const rows = await withTenant(tenantId, (db) => many(db,
    `select r.id, r.use_case, r.status, r.outcome, r.outcome_reason, r.error, r.created_at, r.finished_at,
       coalesce(sum(e.input_tokens), 0)::int as input_tokens, coalesce(sum(e.output_tokens), 0)::int as output_tokens,
       coalesce(array_agg(distinct e.agent || ' ' || e.agent_version) filter (where e.agent is not null), '{}') as agents
     from runs r left join run_events e on e.run_id = r.id
     group by r.id order by r.created_at desc limit $1 offset $2`, [limitOf(c), Math.max(Number(c.req.query("offset")) || 0, 0)]));
  return c.json({ runs: rows });
});

admin.get("/businesses/:id/runs/:runId", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const runId = uuid(c.req.param("runId"));
  const out = await withTenant(tenantId, async (db) => {
    const run = await one(db, "select id, use_case, status, triage, booking, outcome, outcome_reason, error, created_at, finished_at from runs where id = $1", [runId]);
    if (!run) return undefined;
    return { run, events: await many(db, "select at, step, agent, agent_version, model, input_tokens, output_tokens, ms, detail from run_events where run_id = $1 order by id", [runId]) };
  });
  if (!out) throw notFound();
  return c.json(out);
});

// "What happened": the audit log as plain sentences for owners.
admin.get("/businesses/:id/feed", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const before = Number(c.req.query("before")) || undefined;
  const items = await withTenant(tenantId, async (db) => {
    const tz = (await one<{ tz: string }>(db, "select coalesce(settings->>'timezone', 'Europe/London') as tz from tenants where id = app_current_tenant()"))?.tz ?? "Europe/London";
    return feed(db, tz, { before, limit: limitOf(c, 60, 200) });
  });
  // Steps about another location's customers are left out for staff who only see their own.
  const scope = await scopeOf(c, tenantId);
  if (scope) {
    const convIds = [...new Set(items.map((i) => i.conversationId).filter((x): x is string => !!x))];
    const ok = new Set((await withTenant(tenantId, (db) => many<{ id: string }>(db, "select id from conversations where id = any($1::uuid[]) and location_id = any($2::uuid[])", [convIds, scope]))).map((r) => r.id));
    return c.json({ items: items.filter((i) => !i.conversationId || ok.has(i.conversationId)) });
  }
  return c.json({ items });
});

admin.get("/businesses/:id/audit", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  const prefix = (c.req.query("action") ?? "").replace(/[%_\\]/g, "");
  const before = Number(c.req.query("before")) || null;
  const rows = await withTenant(tenantId, (db) => many(db,
    `select id, at, actor, action, entity, entity_id, detail from audit_log a
     where ($1 = '' or action like $1 || '%') and ($2::bigint is null or id < $2) and ${HISTORY_START} order by id desc limit $3`, [prefix, before, limitOf(c, 100, 500)]));
  return c.json({ entries: rows });
});

// ---------------------------------------------------------------- data requests
const person = z.object({
  email: z.string().trim().email().optional(),
  phone: z.string().trim().min(6).optional(),
  confirm: z.string(),
}).refine((p) => !!p.email !== !!p.phone, { message: "Give either an email address or a phone number" });

async function confirmedPerson(c: Context, tenantId: string) {
  const p = await parse(c, person);
  const t = await withTenant(tenantId, (db) => one<{ slug: string }>(db, "select slug from tenants where id = app_current_tenant()"));
  if (!t || p.confirm !== t.slug) throw new HTTPException(400, { message: `Type the business's short name (${t?.slug}) to confirm` });
  return p;
}

admin.get("/businesses/:id/data-requests", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"), "manage");
  const rows = await withTenant(tenantId, (db) => many(db, "select id, kind, requested_by, status, created_at from data_requests order by created_at desc limit 100"));
  return c.json({ requests: rows });
});

admin.post("/businesses/:id/data/export", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const p = await confirmedPerson(c, tenantId);
  const data = await exportPerson(tenantId, p, actor.audit);
  if (!data) throw new HTTPException(404, { message: "Nobody found with those details" });
  return c.json(data);
});

admin.post("/businesses/:id/data/erase", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const p = await confirmedPerson(c, tenantId);
  if (!await erasePerson(tenantId, p, actor.audit)) throw new HTTPException(404, { message: "Nobody found with those details" });
  return c.json({ ok: true });
});

admin.post("/businesses/:id/data/suppress", async (c) => {
  const { tenantId, actor } = tenantAccess(c, c.req.param("id"), "manage");
  const p = await confirmedPerson(c, tenantId);
  const reason = z.string().trim().max(200).default("opted out").parse((await c.req.json().catch(() => ({}))).reason);
  await suppress(tenantId, p, reason, actor.audit);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- agents (platform admin, read-only)
admin.get("/agents", async (c) => {
  requireAdmin(c);
  return c.json(await withAdmin(async (db) => {
    const latest = await loadAgents(db);
    // Platform-wide totals across businesses: numbers only, no message content.
    const usage = await many<{ agent: string; model: string; calls: number; runs: number; input: number; output: number }>(db,
      `select agent, model, count(*)::int as calls, count(distinct run_id)::int as runs,
              coalesce(sum(input_tokens), 0)::int as input, coalesce(sum(output_tokens), 0)::int as output
         from run_events where agent is not null and at > now() - interval '30 days' group by agent, model`);
    const agents = Object.values(latest).map((d) => {
      const rows = usage.filter((u) => u.agent === d.id);
      const cost = rows.reduce((sum, u) => sum + (costUsd(u.model, u.input, u.output) ?? 0), 0);
      const runs = rows.reduce((n, u) => n + u.runs, 0);
      return {
        id: d.id, version: d.version, model: d.model, effort: d.effort ?? null, description: d.description,
        instructions: d.instructions, tools: d.tools, output: d.output.name, maxTokens: d.maxTokens,
        usage: { runs, costUsd: cost, perRunUsd: runs ? cost / runs : null },
      };
    });
    return {
      agents,
      versions: await many(db, "select agent_key, version, created_at, definition->>'model' as model from agent_definitions order by agent_key, created_at desc"),
      pinned: await many(db, "select id, slug, name, settings->'agentVersions' as pinned from tenants order by name"),
    };
  }));
});

// ---------------------------------------------------------------- sign-ups (platform admin): the website's free-trial list
// Platform-wide, not tenant data, so it's read through withAdmin. Only the team sees it; emails are never logged.
admin.get("/platform/signups", async (c) => {
  requireAdmin(c);
  const rows = await withAdmin((db) => many<{ email: string; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; created_at: string; referred_by: string | null;
      welcome_step: number; welcome_next_at: string | null; unsubscribed_at: string | null }>(db,
    `select w.email, w.utm_source, w.utm_medium, w.utm_campaign, w.created_at, t.name as referred_by,
            w.welcome_step, w.welcome_next_at, w.unsubscribed_at
     from waitlist w left join referrals r on r.waitlist_id = w.id left join tenants t on t.id = r.tenant_id order by w.created_at desc limit 500`));
  const linked = new Set((await withAdmin((db) => many<{ email: string }>(db, "select distinct lower(email) as email from tenant_members where email is not null"))).map((r) => r.email));
  return c.json({ signups: rows.map((r) => ({ ...r, hasBusiness: linked.has(r.email) })) });
});

// ---------------------------------------------------------------- scoreboard (platform admin): live trials against the January goal
// "Live" is the outreach plan's definition: one inbound channel connected and one real enquiry handled (a reply approved or sent).
// Platform-wide, so it's read through withAdmin; test businesses and closed ones don't count. Only counts and names, no message text.
const GOAL = { target: 100, deadline: "2027-01-31", label: "live on the free trial" };
const INBOX_KINDS = ["gmail", "outlook", "facebook_page", "instagram", "whatsapp", "web_form", "checkatrade_webhook", "sms_relay"];
export type ScoreStage = "live" | "waiting" | "needs_channel" | "needs_details";
export function scoreStage(b: { details_done: boolean; channel: boolean; handled: boolean }): ScoreStage {
  return b.channel && b.handled ? "live" : b.channel ? "waiting" : b.details_done ? "needs_channel" : "needs_details";
}
admin.get("/platform/scoreboard", async (c) => {
  requireAdmin(c);
  const rows = await withAdmin((db) => many<{ id: string; name: string; slug: string; created_at: string; details_done: boolean; channel: boolean; handled: boolean; first_handled_at: string | null }>(db,
    `select t.id, t.name, t.slug, t.created_at,
            (coalesce(jsonb_array_length(case when jsonb_typeof(t.settings->'services') = 'array' then t.settings->'services' end), 0) > 0
              and coalesce(t.settings->>'signOff', '') <> '' and coalesce(t.settings->>'tone', '') <> '') as details_done,
            exists (select 1 from channel_connections c where c.tenant_id = t.id and c.status = 'active' and c.kind = any($1)) as channel,
            exists (select 1 from drafts d where d.tenant_id = t.id and d.status in ('approved', 'sent')) as handled,
            (select min(d.decided_at) from drafts d where d.tenant_id = t.id and d.status in ('approved', 'sent')) as first_handled_at
     from tenants t where not t.is_test and t.status <> 'closed' order by t.created_at`, [INBOX_KINDS]));
  const signups = await withAdmin(async (db) => ({
    total: (await one<{ n: number }>(db, "select count(*)::int as n from waitlist"))!.n,
    notSetUp: (await one<{ n: number }>(db, "select count(*)::int as n from waitlist w where not exists (select 1 from tenant_members m where lower(m.email) = lower(w.email))"))!.n,
  }));
  const businesses = rows.map((r) => ({ id: r.id, name: r.name, slug: r.slug, createdAt: r.created_at, stage: scoreStage(r), firstHandledAt: r.first_handled_at }));
  const live = businesses.filter((b) => b.stage === "live").length;
  const daysLeft = Math.max(0, Math.ceil((Date.parse(`${GOAL.deadline}T23:59:59Z`) - Date.now()) / 864e5));
  const weeksLeft = daysLeft / 7;
  return c.json({
    goal: { ...GOAL, live, daysLeft, perWeekNeeded: live >= GOAL.target ? 0 : weeksLeft > 0 ? Math.ceil((GOAL.target - live) / weeksLeft) : null },
    funnel: {
      signups: signups.total, signupsNotSetUp: signups.notSetUp, businesses: businesses.length,
      detailsDone: rows.filter((r) => r.details_done).length, channelConnected: rows.filter((r) => r.channel).length, live,
    },
    businesses,
  });
});

// The welcome emails one sign-up has been sent, as sent (text and HTML), plus the ones still to come.
admin.get("/platform/signups/emails", async (c) => {
  requireAdmin(c);
  const email = normaliseEmail(c.req.query("email") ?? "");
  if (!email) throw new HTTPException(400, { message: "Which email?" });
  const w = await withAdmin((db) => one<{ id: string; welcome_step: number; welcome_next_at: string | null }>(db,
    "select id, welcome_step, welcome_next_at from waitlist where email = $1", [email]));
  if (!w) throw new HTTPException(404, { message: "Not on the list." });
  const sent = await withAdmin((db) => many<{ step: number; subject: string; body_text: string; body_html: string; provider_id: string | null; sent_at: string }>(db,
    "select step, subject, body_text, body_html, provider_id, sent_at from waitlist_emails where waitlist_id = $1 order by step", [w.id]));
  const byStep = new Map(sent.map((r) => [r.step, r]));
  const emails = ([1, 2, 3] as const).map((step) => {
    const r = byStep.get(step);
    if (r) return { step, status: "sent", subject: r.subject, text: r.body_text, html: r.body_html, sentAt: r.sent_at, providerId: r.provider_id };
    // Sent before copies were kept: show today's wording, clearly marked as not necessarily what went out.
    const e = welcomeEmail(step, "preview@example.com", `${env.siteUrl}/waitlist/unsubscribe`);
    if (step <= w.welcome_step) return { step, status: "no_copy", subject: e.subject, text: e.text, html: e.html, sentAt: null, providerId: null };
    return { step, status: "pending", subject: e.subject, text: e.text, html: e.html, sentAt: null, providerId: null, due: step === w.welcome_step + 1 ? w.welcome_next_at : null };
  });
  return c.json({ emails });
});

// ---------------------------------------------------------------- AI models (platform admin): which provider runs each agent
admin.get("/platform/agent-models", async (c) => {
  requireAdmin(c);
  const [defs, models, businesses] = await Promise.all([
    withAdmin((db) => loadAgents(db)), agentModels(),
    withAdmin((db) => many<{ id: string; name: string; pack: string }>(db, "select id, name, pack from tenants where status <> 'closed' order by name")),
  ]);
  return c.json({
    providers: PROVIDER_INFO.map((p) => ({ ...p, configured: providerConfigured(p.id) })),
    agents: Object.values(defs).map((d) => ({ id: d.id, builtIn: process.env[`MODEL_${d.id.toUpperCase()}`] ?? d.model })),
    defaults: models.defaults,
    overrides: Object.entries(models.businesses).map(([id, agents]) => ({ id, name: businesses.find((b) => b.id === id)?.name ?? "(closed business)", agents })),
    businesses,
  });
});

const modelChoice = z.object({ provider: z.enum(PROVIDER_IDS as [ProviderId, ...ProviderId[]]), model: z.string().trim().min(1).max(120).regex(/^[\w.:\/-]+$/, "Model names are letters, numbers, dots, dashes and slashes") });

admin.put("/platform/agent-models/:agent", async (c) => {
  const { email } = requireAdmin(c);
  const agent = c.req.param("agent");
  if (!(agent in (await withAdmin((db) => loadAgents(db))))) throw notFound();
  const b = await parse(c, z.object({ choice: modelChoice.nullable(), businessId: z.string().uuid().optional() }));
  if (b.businessId && !(await withAdmin((db) => one(db, "select 1 from tenants where id = $1", [b.businessId])))) throw notFound();
  await setAgentModel(agent, b.choice, b.businessId ?? null, email);
  return c.json({ ok: true });
});

/** One tiny real call, so the team knows a provider and model work before switching an agent to them. */
admin.post("/platform/agent-models/test", async (c) => {
  const { email } = requireAdmin(c);
  const b = await parse(c, modelChoice);
  if (!providerConfigured(b.provider)) return c.json({ ok: false, detail: `No key set yet: ${PROVIDER_INFO.find((p) => p.id === b.provider)!.keys.join(", ")}. Add it in Bitwarden, then run the Deploy production workflow.` });
  try {
    const r = await providers[b.provider].turn({
      model: b.model, maxTokens: 256, system: "You are testing a connection. Call the record_ok tool with ok set to true.",
      tools: [{ name: "record_ok", description: "Record that the connection works.", schema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"] } }],
      turns: [{ role: "user", text: "Please call record_ok." }],
    });
    await withAdmin((db) => audit(db, { tenantId: null, actor: `admin:${email}`, action: "platform.agent_model_tested", entity: "provider", entityId: b.provider, detail: { model: b.model } }));
    const used = r.toolUses.some((u) => u.name === "record_ok");
    return c.json({ ok: used, detail: used ? `${b.model} answered and used a tool, so it can run agents.` : `${b.model} answered but didn't use the tool. Agents need tool use: try another model.` });
  } catch (e: any) {
    return c.json({ ok: false, detail: String(e?.message ?? e).slice(0, 300) });
  }
});

// ---------------------------------------------------------------- live workforce map (platform admin)
// Platform-wide counts only (a sweep across businesses): no names, message text or contact details.
admin.get("/map", async (c) => {
  requireAdmin(c);
  const counts = await withAdmin(async (db) => {
    const kv = async (sql: string) => Object.fromEntries((await many<{ k: string; n: number }>(db, sql)).map((r) => [r.k, r.n]));
    return {
      tenants: await kv("select status as k, count(*)::int as n from tenants group by status"),
      packs: await kv("select pack as k, count(*)::int as n from tenants where status <> 'closed' group by pack"),
      useCases: await kv("select u.use_case as k, count(*)::int as n from tenant_use_cases u join tenants t on t.id = u.tenant_id where u.enabled and t.status = 'active' group by u.use_case"),
      connections: await kv("select kind as k, count(*)::int as n from channel_connections where status = 'active' group by kind"),
      brokenConnections: (await one<{ n: number }>(db, "select count(*)::int as n from channel_connections where status = 'error'"))!.n,
      messagesIn: await kv("select channel as k, count(*)::int as n from messages where direction = 'in' and received_at > now() - interval '7 days' group by channel"),
      runs: await kv("select coalesce(outcome, status) as k, count(*)::int as n from runs where created_at > now() - interval '7 days' group by 1"),
      agentCalls: await kv("select agent as k, count(*)::int as n from run_events where agent is not null and at > now() - interval '7 days' group by agent"),
      drafts: await kv("select status as k, count(*)::int as n from drafts where created_at > now() - interval '7 days' group by status"),
      edited: (await one<{ n: number }>(db, "select count(*)::int as n from drafts where status = 'sent' and body <> original_body and created_at > now() - interval '7 days'"))!.n,
      holds: await kv("select status as k, count(*)::int as n from holds where created_at > now() - interval '7 days' group by status"),
      dataRequests: (await one<{ n: number }>(db, "select count(*)::int as n from data_requests"))!.n,
      suppressed: (await one<{ n: number }>(db, "select count(*)::int as n from suppression"))!.n,
      audit7d: (await one<{ n: number }>(db, "select count(*)::int as n from audit_log where at > now() - interval '7 days'"))!.n,
      retentionRuns: (await one<{ n: number }>(db, "select count(*)::int as n from audit_log where action = 'retention.applied'"))!.n,
      agentVersions: await kv("select agent_key as k, count(*)::int as n from agent_definitions group by agent_key"),
    };
  });
  return c.json({ counts, keys: servicesReady(), agentMode: env.agentMode });
});

// ---------------------------------------------------------------- platform keys (platform admin). Status only: values are never returned.
admin.get("/platform/status", (c) => {
  requireAdmin(c);
  return c.json(platformStatus());
});

// The worker heartbeat for the team panel: last run, and whether jobs are queued with nothing picking them up (HWB-068).
admin.get("/platform/worker", async (c) => {
  requireAdmin(c);
  return c.json(await workerStatus());
});

// Wipes a business's customer history (contacts, conversations, messages, replies, runs, held times, audit trail) so it can
// be demoed from a clean start. Platform admins only, never for a business that has paid, and only with its name typed back.
admin.post("/businesses/:id/clear-history", async (c) => {
  const { email } = requireAdmin(c);
  const id = uuid(c.req.param("id"));
  const { confirm } = await parse(c, z.object({ confirm: z.string().trim() }));
  const t = await withAdmin((db) => one<{ name: string; paying_since: string | null }>(db, "select name, paying_since from tenants where id = $1", [id]));
  if (!t) throw notFound();
  if (t.paying_since) throw new HTTPException(409, { message: "This business has paid, so its history can't be wiped." });
  if (confirm.toLowerCase() !== t.name.trim().toLowerCase()) throw new HTTPException(400, { message: `Type the business name, ${t.name}, to confirm.` });
  return c.json({ ok: true, ...(await clearHistory(id, `admin:${email}`)) });
});

// Switch a demo business to another sector template (its pack, services and price guide). Platform admins only, never for a business that has paid.
admin.post("/businesses/:id/switch-template", async (c) => {
  const { email } = requireAdmin(c);
  const id = uuid(c.req.param("id"));
  const { pack } = await parse(c, z.object({ pack: z.string().trim().min(1).max(40) }));
  if (!switchablePacks(pack)) throw new HTTPException(400, { message: "There is no template with that name." });
  const r = await switchTemplate(id, pack, `admin:${email}`);
  if (r === "not_found") throw notFound();
  if (r === "paid") throw new HTTPException(409, { message: "This business has paid, so its template can't be switched." });
  if (r === "unknown_pack") throw new HTTPException(400, { message: "There is no template with that name." });
  return c.json({ ok: true, ...r });
});

// ---------------------------------------------------------------- test businesses and new features (platform admin)
admin.post("/platform/test-business", async (c) => {
  const { email } = requireAdmin(c);
  const b = await parse(c, z.object({ pack: z.string().regex(/^[a-z_]+$/).default("trades") }));
  return c.json(await createTestBusiness(email, b.pack), 201);
});

admin.get("/platform/features", async (c) => {
  requireAdmin(c);
  const modes = await featureModes();
  const tests = await withAdmin((db) => many(db, "select id, name, slug, status from tenants where is_test and status <> 'closed' order by created_at"));
  return c.json({ features: FEATURES.map((f) => ({ ...f, mode: modes[f.id] })), testBusinesses: tests });
});

admin.put("/platform/features/:feature", async (c) => {
  const { email } = requireAdmin(c);
  const id = z.enum(FEATURES.map((f) => f.id) as [FeatureId, ...FeatureId[]]).parse(c.req.param("feature"));
  const { mode } = await parse(c, z.object({ mode: z.enum(["testing", "everyone"]) }));
  await setFeatureMode(id, mode, email);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- website SEO (platform admin): changes go live within a minute
const WEB_ROOT = "./apps/web/out";
const seoText = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);
const seoFields = z.object({
  title: seoText(70), description: seoText(200), shareTitle: seoText(100), shareDescription: seoText(300),
  shareImage: z.string().uuid().optional(), shareImageAlt: seoText(200),
});

admin.get("/platform/seo", async (c) => {
  requireAdmin(c);
  const [pages, overrides] = await Promise.all([sitePages(WEB_ROOT), seoOverrides()]);
  return c.json({ pages, overrides, imageBase: "/site-images/" });
});

admin.put("/platform/seo", async (c) => {
  const { email } = requireAdmin(c);
  const b = await parse(c, z.object({ path: z.string().max(300), fields: seoFields }));
  if (b.path !== "*" && !(await sitePages(WEB_ROOT)).some((p) => p.path === b.path)) throw new HTTPException(400, { message: "There's no page at that address" });
  const fields = Object.fromEntries(Object.entries(b.fields).filter(([, v]) => v));
  await withAdmin(async (db) => {
    await db.query(
      `insert into platform_settings (key, value, updated_by) values ('seo', jsonb_build_object($1::text, $2::jsonb), $3)
       on conflict (key) do update set value = case when $2::jsonb = '{}'::jsonb then platform_settings.value - $1::text
         else platform_settings.value || jsonb_build_object($1::text, $2::jsonb) end, updated_by = $3, updated_at = now()`,
      [b.path, JSON.stringify(fields), `admin:${email}`]);
    await audit(db, { tenantId: null, actor: `admin:${email}`, action: "platform.seo_changed", entity: "page", entityId: b.path, detail: { fields: Object.keys(fields) } });
  });
  forgetSeoCache();
  return c.json({ ok: true });
});

admin.post("/platform/seo/images", async (c) => {
  const { email } = requireAdmin(c);
  const { data } = await parse(c, z.object({ data: z.string().max(2_000_000).regex(/^[A-Za-z0-9+/=]+$/) }));
  const bytes = Buffer.from(data, "base64");
  if (bytes.length > 1_500_000 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new HTTPException(400, { message: "That picture needs to be a JPEG under 1.5 MB" });
  const row = await withAdmin((db) => one<{ id: string }>(db, "insert into site_images (content_type, data, created_by) values ('image/jpeg', $1, $2) returning id", [bytes, `admin:${email}`]));
  return c.json({ id: row!.id }, 201);
});

// ---------------------------------------------------------------- referrals
admin.get("/platform/referrals", async (c) => {
  requireAdmin(c);
  const rows = await withAdmin((db) => many(db,
    `select r.id, r.status, r.reward_enquiries, r.rewarded_at, r.created_at, t.name as referrer, n.name as referred, w.email
     from referrals r join tenants t on t.id = r.tenant_id left join tenants n on n.id = r.referred_tenant_id left join waitlist w on w.id = r.waitlist_id
     order by r.created_at desc limit 300`));
  return c.json({ enquiries: await referralEnquiries(), referrals: rows });
});

// ---------------------------------------------------------------- pre-built pages for prospects (platform admin only; the public page comes later)
admin.get("/platform/prospect-pages", async (c) => {
  requireAdmin(c);
  const pages = await listProspectPages();
  return c.json({ pages: pages.map((p) => ({ id: p.id, businessName: p.business_name, trade: p.trade, status: p.status, expiresAt: p.expires_at, createdAt: p.created_at, link: `${env.siteUrl}/p/${p.token}` })) });
});

admin.post("/platform/prospect-pages", async (c) => {
  const { email } = requireAdmin(c);
  const p = await createProspectPage(`admin:${email}`, await parse(c, prospectInput));
  return c.json({ id: p.id, link: `${env.siteUrl}/p/${p.token}`, expiresAt: p.expires_at });
});

admin.put("/platform/referrals", async (c) => {
  const { email } = requireAdmin(c);
  const { enquiries } = await parse(c, z.object({ enquiries: z.number().int().min(1).max(500) }));
  await withAdmin(async (db) => {
    await db.query(`insert into platform_settings (key, value, updated_by) values ('referrals', jsonb_build_object('enquiries', $1::int), $2)
                    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`, [enquiries, `admin:${email}`]);
    await audit(db, { tenantId: null, actor: `admin:${email}`, action: "platform.referral_reward", detail: { enquiries } });
  });
  await rewardDue(email);   // anyone already paying and waiting for their reward gets it now
  return c.json({ ok: true });
});

admin.post("/businesses/:id/paying", async (c) => {
  const { email } = requireAdmin(c);
  const id = z.string().uuid().parse(c.req.param("id"));
  if (!(await withAdmin((db) => one(db, "select 1 from tenants where id = $1 and not is_test", [id])))) throw notFound();
  return c.json(await markPaying(id, email));
});

admin.get("/businesses/:id/referrals", async (c) => {
  const { tenantId } = tenantAccess(c, c.req.param("id"));
  if (!(await featuresFor(tenantId)).referrals) throw notFound();
  return c.json(await referralSummary(tenantId));
});

// ---------------------------------------------------------------- integrations (platform admin): who can see each one
admin.get("/platform/integrations", async (c) => {
  requireAdmin(c);
  return c.json({ integrations: await integrationsOverview(), ready: { jobber: env.jobberReady, outlook: env.microsoftReady } });
});

admin.put("/platform/integrations/:integration", async (c) => {
  const { email } = requireAdmin(c);
  const id = z.enum(INTEGRATION_IDS as [IntegrationId, ...IntegrationId[]]).parse(c.req.param("integration"));
  const v = await parse(c, z.object({ mode: z.enum(["hidden", "chosen", "everyone"]), businesses: z.array(z.string().uuid()).max(500).default([]) }));
  await setIntegrationVisibility(id, v, email);
  return c.json({ ok: true });
});

admin.post("/platform/test/:service", async (c) => {
  const { email } = requireAdmin(c);
  const service = z.enum(["claude", "google", "whatsapp", "whatsapp_signup", "jobber", "microsoft", "email", "human_check"]).parse(c.req.param("service"));
  const result = await testService(service);
  await withAdmin((db) => audit(db, { tenantId: null, actor: `admin:${email}`, action: "platform.key_tested", entity: "service", entityId: service, detail: { ok: result.ok } }));
  return c.json(result);
});
