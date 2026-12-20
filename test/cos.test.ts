// Chief of staff: back-office jobs that report to the owner. Needs a throwaway Postgres in TEST_DATABASE_URL: it is wiped.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";
process.env.WA_APP_SECRET = "x"; process.env.WA_VERIFY_TOKEN = "x"; process.env.GOOGLE_CLIENT_ID = "x"; process.env.GOOGLE_CLIENT_SECRET = "x";

const { getPool, closePool, withTenant, one, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { syncAgents } = await import("../src/cli/agents-sync.js");
const { createTenant } = await import("../src/onboarding.js");
const { releaseQueue } = await import("../src/jobs/queue.js");
const { runCosJob, nextRunAt, briefFacts, dueCosJobs, dayPlan, routeAsk, chooseMember } = await import("../src/workflows/chief-of-staff.js");
const { loadTenant } = await import("../src/tenants.js");

let A: string, B: string;
const enable = (t: string, on: boolean, cap = 200) => withTenant(t, (db) => db.query(
  `insert into tenant_use_cases (tenant_id, use_case, enabled, config) values (app_current_tenant(), 'chief_of_staff', $1, jsonb_build_object('monthlySearches', $2::int))
   on conflict (tenant_id, use_case) do update set enabled = excluded.enabled, config = excluded.config`, [on, cap]));
const addJob = (t: string, kind: string, brief: object, schedule = "weekly") => withTenant(t, (db) => one<{ id: string }>(db,
  "insert into cos_jobs (tenant_id, kind, title, brief, schedule) values (app_current_tenant(), $1, $1, $2, $3) returning id", [kind, JSON.stringify(brief), schedule])).then((r) => r!.id);
const report = (t: string, id: string) => withTenant(t, (db) => one<any>(db, "select * from cos_reports where id = $1", [id]));

before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  await syncAgents(() => {});
  A = (await createTenant({ slug: "cos-a", name: "Cos A", pack: "trades", owner: { name: "Dan", whatsapp: "07700 900011" } })).id;
  B = (await createTenant({ slug: "cos-b", name: "Cos B", pack: "trades", owner: { name: "Bea", whatsapp: "07700 900012" } })).id;
});
after(async () => { await releaseQueue(); await closePool(); });

test("schedule: daily at 06:00 UK time, weekly on Monday at 06:00", () => {
  const tz = "Europe/London";
  assert.equal(nextRunAt("daily", tz, new Date("2026-12-09T05:00:00Z"))!.toISOString(), "2026-12-09T06:00:00.000Z");
  assert.equal(nextRunAt("daily", tz, new Date("2026-12-09T07:00:00Z"))!.toISOString(), "2026-12-10T06:00:00.000Z");
  assert.equal(nextRunAt("weekly", tz, new Date("2026-12-09T07:00:00Z"))!.toISOString(), "2026-12-14T06:00:00.000Z"); // Wed -> Mon
  assert.equal(nextRunAt("daily", tz, new Date("2026-07-01T04:30:00Z"))!.toISOString(), "2026-07-01T05:00:00.000Z"); // BST
  assert.equal(nextRunAt("once", tz), null);
  assert.equal(nextRunAt("monthly", tz, new Date("2026-12-09T07:00:00Z"))!.toISOString(), "2027-01-01T06:00:00.000Z");
  assert.equal(nextRunAt("monthly", tz, new Date("2027-01-01T05:00:00Z"))!.toISOString(), "2027-01-01T06:00:00.000Z");
});

test("switched off: a job is skipped, with the reason", async () => {
  const j = await addJob(A, "competitor_watch", { competitors: [{ name: "Rival Plumbing", website: "https://rival.example" }] });
  const r = await report(A, (await runCosJob(A, j))!);
  assert.equal(r.status, "skipped");
  assert.match(r.error, /switched off/);
});

test("competitor watch: a report with sourced findings, recorded in the audit log without its text", async () => {
  await enable(A, true);
  const j = await addJob(A, "competitor_watch", { competitors: [{ name: "Rival Plumbing", website: "https://rival.example" }, { name: "Pipe Pros", website: "https://pipes.example" }] });
  const r = await report(A, (await runCosJob(A, j))!);
  assert.equal(r.status, "done");
  assert.equal(r.body.findings.length, 2);
  assert.ok(r.body.findings.every((f: any) => f.sources.length > 0));
  const a = await withTenant(A, (db) => one<any>(db, "select detail from audit_log where action = 'cos.report_ready' order by id desc limit 1"));
  assert.equal(a.detail.kind, "competitor_watch");
  assert.ok(!JSON.stringify(a.detail).includes("Rival"), "no report content in the audit log");
});

test("a one-off research job switches itself off after running", async () => {
  const j = await addJob(A, "research", { question: "What do plumbers in Bristol charge for a boiler service?" }, "once");
  const r = await report(A, (await runCosJob(A, j))!);
  assert.equal(r.status, "done");
  const job = await withTenant(A, (db) => one<any>(db, "select enabled from cos_jobs where id = $1", [j]));
  assert.equal(job.enabled, false);
});

test("monthly web-search cap: research is skipped once it's used up; the morning brief still runs", async () => {
  await enable(A, true, 0);
  const j = await addJob(A, "reviews", {});
  const r = await report(A, (await runCosJob(A, j))!);
  assert.equal(r.status, "skipped");
  assert.match(r.error, /web searches are used up/);
  const b = await addJob(A, "morning_brief", {}, "daily");
  assert.equal((await report(A, (await runCosJob(A, b))!)).status, "done");
  await enable(A, true, 200);
});

test("morning brief: built from counts and short facts, with no contact details", async () => {
  await runCosJob(A, await addJob(A, "research", { question: "What do Bristol plumbers charge per hour?" }, "once"));   // found since the last brief
  const facts = await withTenant(A, async (db) => briefFacts(db, await loadTenant(db, A)));
  const s = JSON.stringify(facts);
  assert.ok(!/@|\+44|07700/.test(s), "no email addresses or phone numbers");
  assert.ok(facts.reports.length >= 1, "includes what the other jobs found");
  assert.equal(typeof facts.waiting.repliesToApprove, "number");
});

test("another business can't see the jobs or reports (row-level security)", async () => {
  const jobs = await withTenant(B, (db) => many(db, "select id from cos_jobs"));
  const reps = await withTenant(B, (db) => many(db, "select id from cos_reports"));
  assert.equal(jobs.length, 0);
  assert.equal(reps.length, 0);
});

test("scheduler: only due jobs of switched-on businesses run, and the next run moves forward", async () => {
  const due = await addJob(A, "morning_brief", {}, "daily");
  const off = await addJob(B, "morning_brief", {}, "daily");
  const past = new Date(Date.now() - 60_000);
  await withTenant(A, (db) => db.query("update cos_jobs set next_run_at = $2 where id = $1", [due, past]));
  await withTenant(B, (db) => db.query("update cos_jobs set next_run_at = $2 where id = $1", [off, past]));
  const picked = await dueCosJobs();
  assert.ok(picked.some((p) => p.jobId === due));
  assert.ok(!picked.some((p) => p.jobId === off), "business B hasn't had it switched on");
  const next = await withTenant(A, (db) => one<any>(db, "select next_run_at from cos_jobs where id = $1", [due]));
  assert.ok(new Date(next.next_run_at) > new Date());
});

test("the other helpers: buyer, recruiter, funding finder and salesperson jobs run and say who found what", async () => {
  await enable(A, true, 200);
  for (const [kind, brief] of [["buying", { items: "10 x 15mm copper elbows" }], ["hiring", { need: "A labourer for Saturdays" }], ["funding", {}], ["find_work", {}], ["price_check", {}], ["seasonal_ideas", {}]] as const) {
    const r = await report(A, (await runCosJob(A, await addJob(A, kind, brief, "once")))!);
    assert.equal(r.status, "done", kind);
  }
  const facts = await withTenant(A, async (db) => briefFacts(db, await loadTenant(db, A)));
  const who = new Set(facts.reports.map((r: any) => r.who));
  for (const name of ["Buyer", "Recruiter", "Funding finder", "Salesperson", "Marketing assistant"]) assert.ok(who.has(name), name);
});

test("quote from notes: code adds up the total, contact details are masked, and the notes are deleted", async () => {
  const j = await addJob(A, "quote_from_notes", { notes: "Kitchen floor 4x3m for Pat, pat@example.com 07700 900123, LVT oak" }, "once");
  const r = await report(A, (await runCosJob(A, j))!);
  assert.equal(r.status, "done");
  assert.equal(r.body.total, null, "a line without a price means no total");
  const job = await withTenant(A, (db) => one<any>(db, "select brief from cos_jobs where id = $1", [j]));
  assert.deepEqual(job.brief, {}, "notes removed after use");
});

test("renewals: due within 30 days appear in the morning update; other businesses can't see them", async () => {
  await withTenant(A, (db) => db.query("insert into cos_renewals (tenant_id, name, due_on) values (app_current_tenant(), 'Van MOT', current_date + 10), (app_current_tenant(), 'Insurance', current_date + 200), (app_current_tenant(), 'Gas Safe', current_date - 2)"));
  const facts = await withTenant(A, async (db) => briefFacts(db, await loadTenant(db, A)));
  const names = facts.renewals.map((r: any) => r.name);
  assert.ok(names.includes("Van MOT") && names.includes("Gas Safe") && !names.includes("Insurance"));
  assert.equal((facts.renewals.find((r: any) => r.name === "Gas Safe") as any).overdueByDays, 2);
  assert.equal((await withTenant(B, (db) => many(db, "select id from cos_renewals"))).length, 0);
});

test("day plan: flags back and forth between areas, and tight gaps", async () => {
  const plan = await withTenant(A, async (db) => {
    const tz = "Europe/London";
    const day = "2027-03-03";                     // a Wednesday
    const mk = async (start: string, end: string, postcode: string) => {
      const c = await one<{ id: string }>(db, "insert into contacts (tenant_id, name) values (app_current_tenant(), 'X') returning id");
      const v = await one<{ id: string }>(db, "insert into conversations (tenant_id, contact_id) values (app_current_tenant(), $1) returning id", [c!.id]);
      const m = await one<{ id: string }>(db, "insert into messages (tenant_id, conversation_id, direction, channel, body) values (app_current_tenant(), $1, 'in', 'email', 'x') returning id", [v!.id]);
      await db.query("insert into runs (tenant_id, message_id, use_case, status, triage) values (app_current_tenant(), $1, 'answer_enquiries', 'done', $2)", [m!.id, JSON.stringify({ postcode })]);
      await db.query("insert into holds (tenant_id, conversation_id, contact_id, start_at, end_at, status, service) values (app_current_tenant(), $1, $2, $3, $4, 'confirmed', 'Visit')",
        [v!.id, c!.id, new Date(`${day}T${start}:00Z`), new Date(`${day}T${end}:00Z`)]);
    };
    await mk("09:00", "10:00", "BS7 8AA"); await mk("10:10", "11:00", "BS3 1AA"); await mk("13:00", "14:00", "BS7 9ZZ");
    return dayPlan(db, tz, day, 1);
  });
  const d = plan.days[0];
  assert.deepEqual(d.visits.map((v) => v.area), ["BS7", "BS3", "BS7"]);
  assert.ok(d.warnings.some((w) => /Back and forth/.test(w)));
  assert.ok(d.warnings.some((w) => /Only 10 minutes between BS7 and BS3/.test(w)));
});

test("rebooking reminders and win-back: drafts that wait for the owner, once per customer, never in watch mode or to opted-out people", async () => {
  const { setTenantStatus } = await import("../src/onboarding.js");
  const customer = async (name: string, email: string, endedDaysAgo: number) => withTenant(A, async (db) => {
    const c = await one<{ id: string }>(db, "insert into contacts (tenant_id, name) values (app_current_tenant(), $1) returning id", [name]);
    await db.query("insert into contact_identities (tenant_id, contact_id, kind, value) values (app_current_tenant(), $1, 'email', $2)", [c!.id, email]);
    const v = await one<{ id: string }>(db, "insert into conversations (tenant_id, contact_id, created_at) values (app_current_tenant(), $1, now() - make_interval(days => $2 + 1)) returning id", [c!.id, endedDaysAgo]);
    await db.query("insert into holds (tenant_id, conversation_id, contact_id, start_at, end_at, status, service) values (app_current_tenant(), $1, $2, now() - make_interval(days => $3, hours => 1), now() - make_interval(days => $3), 'confirmed', 'Boiler service')",
      [v!.id, c!.id, endedDaysAgo]);
    return v!.id;
  });
  const conv = await customer("Sam Lee", "sam@example.com", 7 * 53);
  await customer("Opted Out", "out@example.com", 7 * 53);
  await withTenant(A, (db) => db.query("insert into suppression (tenant_id, kind, value) values (app_current_tenant(), 'email', 'out@example.com')"));
  const j = await addJob(A, "rebooking", { afterWeeks: 52 }, "weekly");

  await setTenantStatus(A, "watching");
  assert.equal((await report(A, (await runCosJob(A, j))!)).status, "skipped", "nothing goes out in watch mode");
  await setTenantStatus(A, "active");

  const r = await report(A, (await runCosJob(A, j))!);
  assert.equal(r.status, "done");
  assert.equal(r.body.made, 1);
  assert.equal(r.body.skipped, 1, "the opted-out customer is skipped");
  const d = await withTenant(A, (db) => one<any>(db, "select kind, category, status, body from drafts where conversation_id = $1", [conv]));
  assert.equal(d.kind, "rebook"); assert.equal(d.category, "rebooking_reminder"); assert.equal(d.status, "pending_approval");
  assert.match(d.body, /Hi Sam, it's been about a year since your boiler service/);
  assert.equal((await report(A, (await runCosJob(A, j))!)).body.made, 0, "once per customer");

  const w = await addJob(A, "win_back", { afterMonths: 12 }, "monthly");
  const wr = await report(A, (await runCosJob(A, w))!);
  assert.equal(wr.status, "done");
  assert.equal(wr.body.made, 0, "Sam already has a message waiting");
});

test("bookkeeper: payment reminders at 7, 14 and 30 days overdue, once each; money summary; other businesses can't see them", async () => {
  const { clients } = await import("../src/integrations/index.js");
  const { connectAccounting } = await import("../src/accounting.js");
  const today = new Date().toISOString().slice(0, 10);
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  let invoices = [
    { id: "inv-1", number: "1042", customer: "Kit Moss", email: "kit@example.com", amountDue: 240, currency: "GBP", dueDate: daysAgo(9) },
    { id: "inv-2", number: "1043", customer: "No Email Ltd", email: null, amountDue: 80, currency: "GBP", dueDate: daysAgo(40) },
    { id: "inv-3", number: "1044", customer: "Not Yet", email: "notyet@example.com", amountDue: 50, currency: "GBP", dueDate: daysAgo(3) },
  ] as any[];
  let refreshed = 0;
  const original = clients.accounting.xero;
  clients.accounting.xero = {
    ...original,
    account: async () => ({ id: "org-1", name: "Cos A Ltd" }),
    refresh: async (t: any) => { refreshed++; return { ...t, access_token: "new", expires_at: Date.now() + 3_600_000 }; },
    overdueInvoices: async () => invoices,
    summary: async () => ({ outstanding: 1200, overdue: 320, paidIn: 450, currency: "GBP" }),
  } as any;
  try {
    const sk = await report(A, (await runCosJob(A, await addJob(A, "money_summary", {}, "weekly")))!);
    assert.equal(sk.status, "skipped"); assert.match(sk.error, /Connect Xero/);

    await connectAccounting(A, "xero", { access_token: "old", refresh_token: "r", expires_at: Date.now() - 1000 }, "owner");
    const j = await addJob(A, "invoice_chasing", {}, "daily");
    const r = await report(A, (await runCosJob(A, j))!);
    assert.equal(r.status, "done", r.error);
    assert.equal(r.body.made, 1); assert.equal(r.body.skipped, 1, "no email address: left for the owner");
    assert.equal(refreshed, 1, "expired tokens are refreshed");
    const d = await withTenant(A, (db) => one<any>(db, "select kind, category, status, body from drafts where kind = 'invoice'"));
    assert.equal(d.category, "invoice_reminder"); assert.equal(d.status, "pending_approval");
    assert.match(d.body, /Hi Kit,\n\nJust a friendly reminder that invoice 1042 for £240\.00 was due on/);
    const saved = await withTenant(A, (db) => one<any>(db, "select secret_ciphertext from channel_connections where kind = 'xero'"));
    assert.ok(!saved.secret_ciphertext.includes("new"), "tokens are stored encrypted");

    assert.equal((await report(A, (await runCosJob(A, j))!)).body.made, 0, "once per stage");
    invoices = [{ ...invoices[0], dueDate: daysAgo(15) }];
    await withTenant(A, (db) => db.query("update drafts set status = 'sent' where kind = 'invoice'"));
    assert.equal((await report(A, (await runCosJob(A, j))!)).body.made, 1, "a second reminder at 14 days");

    const m = await report(A, (await runCosJob(A, await addJob(A, "money_summary", {}, "weekly")))!);
    assert.equal(m.status, "done");
    assert.match(m.summary, /Owed to you: £1,200\.00, of which £320\.00 is overdue\. Paid in this week: £450\.00\./);

    const audits = await withTenant(A, (db) => many<any>(db, "select detail from audit_log where action = 'invoice.drafted'"));
    assert.ok(audits.length >= 2 && audits.every((a) => !JSON.stringify(a.detail).includes("240")), "no message text in the audit log");
    assert.equal((await withTenant(B, (db) => many(db, "select * from invoice_reminders"))).length, 0);
    assert.equal((await withTenant(B, (db) => many(db, "select * from channel_connections where kind = 'xero'"))).length, 0);
    assert.ok(today);
  } finally {
    clients.accounting.xero = original;
  }
});

test("Google reviews: a reply draft per new review; low ratings always come to the owner; approved replies post to Google; other businesses can't see them", async () => {
  const { clients } = await import("../src/integrations/index.js");
  const { connectGoogleBusiness } = await import("../src/google-business.js");
  const { sendOutbox } = await import("../src/outbox.js");
  const ago = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  const posted: { name: string; comment: string }[] = [];
  const original = clients.googleBusiness;
  clients.googleBusiness = {
    ...original,
    locations: async () => [{ account: "accounts/1", location: "locations/9", title: "Cos A Plumbing" }],
    reviews: async () => [
      { name: "accounts/1/locations/9/reviews/r1", reviewer: "Kit Moss", stars: 5, comment: "Fixed our boiler fast, call 07700 900123 any time", createdAt: ago(1), replied: false },
      { name: "accounts/1/locations/9/reviews/r2", reviewer: "Ana Diaz", stars: 2, comment: "Late and messy", createdAt: ago(2), replied: false },
      { name: "accounts/1/locations/9/reviews/r3", reviewer: "Old One", stars: 5, comment: "Great", createdAt: ago(90), replied: false },
      { name: "accounts/1/locations/9/reviews/r4", reviewer: "Done Already", stars: 4, comment: "Good", createdAt: ago(1), replied: true },
    ],
    reply: async (_t, name, comment) => { posted.push({ name, comment }); },
  };
  try {
    const j = await addJob(A, "google_reviews", {}, "daily");
    assert.match((await report(A, (await runCosJob(A, j))!)).error, /Connect your Google Business Profile/);
    await connectGoogleBusiness(A, { access_token: "t", refresh_token: "r", expires_at: Date.now() + 3_600_000 }, "owner");
    const r = await report(A, (await runCosJob(A, j))!);
    assert.equal(r.status, "done", r.error);
    assert.equal(r.body.made, 2, "old and already-answered reviews are left alone");
    assert.equal(r.body.forYou, 1);
    const drafts = await withTenant(A, (db) => many<any>(db,
      "select d.*, g.stars from drafts d join google_reviews g on g.draft_id = d.id order by g.stars desc"));
    assert.equal(drafts[0].category, "review_reply"); assert.equal(drafts[0].reply_route, "google_review"); assert.equal(drafts[0].status, "pending_approval");
    assert.match(drafts[0].body, /Thanks so much, Kit!/);
    assert.equal(drafts[1].category, null, "a 2-star review is never automated");
    assert.equal(drafts[1].needs_attention, true);
    const msg = await withTenant(A, (db) => one<any>(db, "select channel, body from messages where conversation_id = $1", [drafts[0].conversation_id]));
    assert.equal(msg.channel, "google_review");
    assert.equal((await report(A, (await runCosJob(A, j))!)).body.made, 0, "each review once");

    await withTenant(A, (db) => db.query("update drafts set status = 'approved', decided_at = now() where id = $1", [drafts[0].id]));
    await sendOutbox(A, drafts[0].id);
    assert.deepEqual(posted, [{ name: "accounts/1/locations/9/reviews/r1", comment: drafts[0].body }]);
    assert.equal((await withTenant(A, (db) => one<any>(db, "select status from drafts where id = $1", [drafts[0].id]))).status, "sent");

    const audits = await withTenant(A, (db) => many<any>(db, "select detail from audit_log where action = 'review.drafted'"));
    assert.ok(audits.every((a) => !JSON.stringify(a.detail).includes("boiler")), "no review text in the audit log");
    assert.equal((await withTenant(B, (db) => many(db, "select * from google_reviews"))).length, 0);
  } finally {
    clients.googleBusiness = original;
  }
});

test("posts from job photos: photos go to the model as pictures and are deleted afterwards", async () => {
  const j = await addJob(A, "social_posts", { note: "New oak floor", photos: [{ mediaType: "image/jpeg", data: "aGVsbG8=" }] }, "once");
  const r = await report(A, (await runCosJob(A, j))!);
  assert.equal(r.status, "done", r.error);
  assert.equal(r.body.facebook, "Mock Facebook post.");
  assert.match(r.summary, /Blur the house number/);
  const left = await withTenant(A, (db) => one<any>(db, "select brief from cos_jobs where id = $1", [j]));
  assert.deepEqual(left.brief, {}, "photos aren't kept");
});

test("morning update offers duties that are not on yet: picked by code, never switched on, at most two, per business", async () => {
  const C = (await createTenant({ slug: "cos-c", name: "Cos C", pack: "trades", owner: { name: "Cy", whatsapp: "07700 900013" } })).id;
  const conn = (t: string, kind: string) => withTenant(t, (db) => db.query(
    "insert into channel_connections (tenant_id, kind, external_id, secret_ciphertext, config) values (app_current_tenant(), $1, $1 || '-ext', 'x', '{}')", [kind]));
  const facts = (t: string, now = new Date()) => withTenant(t, async (db) => briefFacts(db, await loadTenant(db, t), now));
  const jobCount = (t: string) => withTenant(t, (db) => one<{ n: number }>(db, "select count(*)::int as n from cos_jobs")).then((r) => r!.n);

  assert.deepEqual((await facts(C)).suggestions, [], "nothing to offer with nothing connected");
  await conn(C, "google_business");
  const before = await jobCount(C);
  assert.deepEqual((await facts(C)).suggestions.map((s) => s.kind), ["google_reviews"]);
  assert.equal(await jobCount(C), before, "building the brief creates no jobs");
  assert.deepEqual((await facts(A)).suggestions, [], "a business with no connections is unaffected");

  await conn(C, "xero");
  await withTenant(C, (db) => db.query("insert into cos_jobs (tenant_id, kind, title, brief, schedule) values (app_current_tenant(), 'google_reviews', 'g', '{}', 'daily')"));
  assert.deepEqual((await facts(C)).suggestions.map((s) => s.kind), ["invoice_chasing"], "a duty that is on is not offered again");

  // two repeat bookings make a third candidate; still at most two are offered
  await withTenant(C, async (db) => {
    const c = await one<{ id: string }>(db, "insert into contacts (tenant_id, name) values (app_current_tenant(), 'Repeat Customer') returning id");
    for (const d of [1, 2]) await db.query("insert into holds (tenant_id, contact_id, start_at, end_at, status) values (app_current_tenant(), $1, now() + ($2 || ' days')::interval, now() + ($2 || ' days')::interval + interval '1 hour', 'confirmed')", [c!.id, d]);
  });
  assert.ok((await facts(C)).suggestions.length <= 2);

  // an offer already shown this week is not repeated
  await withTenant(C, (db) => db.query("insert into cos_reports (tenant_id, job_id, kind, title, status, body) values (app_current_tenant(), null, 'morning_brief', 'x', 'done', $1)",
    [JSON.stringify({ suggestions: [{ kind: "invoice_chasing", why: "x" }] })]));
  assert.ok(!(await facts(C)).suggestions.some((s) => s.kind === "invoice_chasing"));
  assert.ok((await facts(C, new Date(Date.now() + 8 * 86_400_000))).suggestions.some((s) => s.kind === "invoice_chasing"), "offered again after a week");
});

test("Ask your team: code checks the router's answer; the audit holds no question text", async () => {
  const ask = (q: string) => withTenant(A, async (db) => routeAsk(db, await loadTenant(db, A), q));
  assert.equal(await ask("What should I charge for a boiler service?"), "sales");
  assert.equal(await ask("What are my competitors doing on Instagram?"), "marketing");
  assert.equal(await ask("purple monkey dishwasher"), "unsure");
  assert.equal(chooseMember("robot"), "unsure", "an answer outside the set becomes unsure");
  assert.equal(chooseMember(undefined), "unsure");
  assert.equal(chooseMember("sales"), "sales");
  const rows = await withTenant(A, (db) => many<any>(db, "select detail from audit_log where action = 'cos.ask_routed'"));
  assert.ok(rows.length >= 3);
  assert.ok(rows.every((r) => Object.keys(r.detail).join() === "member"), "member only");
  assert.ok(!JSON.stringify(rows).match(/boiler|competitors|monkey/));
});
