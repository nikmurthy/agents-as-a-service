// Learning from the owner's decisions: what each draft was based on is kept (masked), rejections can say why,
// a new drafting version can be tested on real enquiries, and judged replies export as training data.
// Needs a throwaway Postgres in TEST_DATABASE_URL: it is wiped at the start.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";
process.env.WA_APP_SECRET = "test-app-secret";
process.env.WA_VERIFY_TOKEN = "verify-me";
process.env.GOOGLE_CLIENT_ID = "gid";
process.env.GOOGLE_CLIENT_SECRET = "gsecret";
process.env.PUBLIC_BASE_URL = "https://platform.example";

const { getPool, closePool, withTenant, one, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { syncAgents } = await import("../src/cli/agents-sync.js");
const { clients } = await import("../src/integrations/index.js");
const { createTenant, connectWhatsApp, setTenantStatus } = await import("../src/onboarding.js");
const { app } = await import("../src/app.js");
const { taskList } = await import("../src/jobs/tasks.js");
const { releaseQueue } = await import("../src/jobs/queue.js");
const { approveDraft, editAndApproveDraft, rejectDraft, setRejectReason } = await import("../src/decisions.js");
const { evaluateTenant, evalCases, summarise, MIN_CASES } = await import("../src/learning/eval.js");
const { trainingRows, toJsonl } = await import("../src/learning/export.js");
const { erasePerson } = await import("../src/data-rights.js");
const { runOnce, Logger } = await import("graphile-worker");
const { fakeGoogle, fakeWhatsApp, waWebhook } = await import("./fakes.js");

clients.google = fakeGoogle().client;
const wa = fakeWhatsApp();
clients.whatsapp = wa.client;

const jobErrors: string[] = [];
const logger = new Logger(() => (level, message) => { if (level === "error") jobErrors.push(message); });
async function drain() {
  for (let i = 0; i < 6; i++) await runOnce({ pgPool: getPool(), taskList, logger });
  assert.deepEqual(jobErrors, [], "jobs should not fail");
}
async function postWhatsApp(body: unknown) {
  const raw = JSON.stringify(body);
  const sig = "sha256=" + createHmac("sha256", process.env.WA_APP_SECRET!).update(raw).digest("hex");
  return app.request("/webhooks/whatsapp", { method: "POST", body: raw, headers: { "content-type": "application/json", "x-hub-signature-256": sig } });
}

let A: string, B: string, ownerId: string;
const owner = () => ({ memberId: ownerId, audit: `member:${ownerId}` });
const latest = () => withTenant(A, (db) => one<any>(db, "select * from drafts where status = 'pending_approval' order by created_at desc limit 1"));
let n = 0;
async function enquiry(text = "Hi, could you quote for laminate in our lounge? Call me on 07700 900123.") {
  const phone = `+4477009008${String(++n).padStart(2, "0")}`;
  await postWhatsApp(waWebhook("TENANT_WA", phone, { type: "text", text: { body: text } }, `Customer${n} Jones`));
  await drain();
  return { phone, draft: await latest() };
}

before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  await syncAgents(() => {});
  A = (await createTenant({ slug: "marks-flooring", name: "Mark's Flooring", pack: "flooring", owner: { name: "Mark", whatsapp: "07700 900001" }, settings: { signOff: "Mark" } })).id;
  B = (await createTenant({ slug: "other-biz", name: "Other Business", pack: "trades", owner: { name: "Olu", whatsapp: "07700 900002" } })).id;
  await connectWhatsApp(A, "TENANT_WA", "tenant-wa-token");
  await setTenantStatus(A, "active");
  await setTenantStatus(B, "active");
  // Don't offer automation during these tests: every reply should wait for the owner.
  await withTenant(A, (db) => db.query("update tenant_use_cases set config = '{\"learnAfter\": 1000}' where use_case = 'answer_enquiries'"));
  ownerId = (await withTenant(A, (db) => one<{ id: string }>(db, "select id from tenant_members where role = 'owner'")))!.id;
});

after(async () => { await releaseQueue(); await closePool(); });

test("each draft keeps what the drafting agent was given (masked) and which version wrote it", async () => {
  const { draft } = await enquiry();
  assert.ok(draft.agent_input, "input kept");
  assert.equal(draft.agent_version, "1.5.0");
  const input = JSON.stringify(draft.agent_input);
  assert.match(input, /laminate/);
  assert.doesNotMatch(input, /07700 ?900123/, "phone number masked, as agents see it");
  assert.doesNotMatch(input, /Jones/, "surname not kept");
  assert.equal(draft.agent_input.message.customerFirstName, `Customer${n}`);
  await approveDraft(A, owner(), draft.id);
  await drain();
});

test("a rejection can say why; the reason is from a fixed list and the audit holds no text", async () => {
  const { draft: d } = await enquiry("Do you fit vinyl in bathrooms?");
  await rejectDraft(A, owner(), d.id);
  assert.equal(await setRejectReason(A, owner(), d.id, "should_not_reply"), true);
  const row = await withTenant(A, (db) => one(db, "select status, reject_reason from drafts where id = $1", [d.id]));
  assert.deepEqual([row.status, row.reject_reason], ["rejected", "should_not_reply"]);
  const a = await withTenant(A, (db) => one(db, "select detail from audit_log where action = 'draft.reject_reason' and entity_id = $1", [d.id]));
  assert.deepEqual(a.detail, { reason: "should_not_reply" });
  await assert.rejects(withTenant(A, (db) => db.query("update drafts set reject_reason = 'he was rude' where id = $1", [d.id])), /check constraint/);
  // Only a rejected draft can be given a reason.
  const { draft: other } = await enquiry("Do you do herringbone?");
  assert.equal(await setRejectReason(A, owner(), other.id, "too_long"), false);
  await approveDraft(A, owner(), other.id);
  await drain();
});

test("a test run replays real decided replies and says whether the new version is ready", async () => {
  // Build up enough decided replies: approved as written, one heavily rewritten.
  for (let i = 0; i < MIN_CASES; i++) { await approveDraft(A, owner(), (await enquiry(`Could you quote for oak flooring, job ${i}?`)).draft.id); await drain(); }
  const { draft } = await enquiry("Price for a hallway please");
  await editAndApproveDraft(A, owner(), draft.id, `Hiya Customer${n} Jones, Mark here. Hallways usually take half a day; I'll pop round Tuesday to measure, does that work? Ring 07700 900999 if not.`);
  await drain();

  const cases = await withTenant(A, (db) => evalCases(db, 100));
  assert.equal(cases.length, MIN_CASES + 4);
  assert.ok(cases.every((c) => c.input && !JSON.stringify(c).match(/07700 ?900123/)), "cases are masked");
  assert.deepEqual(new Set(cases.map((c) => c.decision)), new Set(["approved_unchanged", "edited", "rejected"]));

  const r = await evaluateTenant(A, "drafting", { actor: "admin:test" });
  assert.equal(r.cases, MIN_CASES + 4);
  assert.equal(r.candidateVersion, "1.5.0");
  assert.equal(r.newPass, r.oldPass, "same version, same results");
  assert.deepEqual(r.regressions, []);
  assert.ok(r.graderAgreement! >= 0.8, "the grader agrees with the owner's real decisions");
  assert.equal(r.verdict, "ready");
  assert.ok(r.results.every((x) => x.newReply === undefined), "no reply text unless asked for");
  const audited = await withTenant(A, (db) => one(db, "select detail from audit_log where action = 'agent.tested' order by id desc limit 1"));
  assert.equal(audited.detail.verdict, "ready");
  assert.doesNotMatch(JSON.stringify(audited.detail), /laminate|oak/);
});

test("the rules for 'ready' are in code: worse results, new fact problems or a few cases mean not ready", () => {
  const base = (i: number, oldPass: boolean, newPass: boolean, newFacts = true) => ({
    draftId: `d${i}`, decision: "approved_unchanged" as const, oldVersion: "1.5.0",
    old: { pass: oldPass, matchesOwner: 5, factsOk: true }, new: { pass: newPass, matchesOwner: 3, factsOk: newFacts, closeness: 0.5, issues: [] },
  });
  const choice = { provider: "anthropic" as const, model: "claude-haiku-5-5" };
  const worse = summarise("t", "drafting", "1.6.0", choice, Array.from({ length: 12 }, (_, i) => base(i, true, i > 3)), 0.01);
  assert.equal(worse.verdict, "not_ready");
  assert.equal(worse.regressions.length, 4);
  const facts = summarise("t", "drafting", "1.6.0", choice, Array.from({ length: 12 }, (_, i) => base(i, true, true, i !== 0)), 0.01);
  assert.equal(facts.verdict, "not_ready");
  assert.match(facts.reasons.join(" "), /facts wrong/);
  const few = summarise("t", "drafting", "1.6.0", choice, [base(1, true, true)], 0);
  assert.equal(few.verdict, "too_few_cases");
});

test("another business's decided replies are never used or seen", async () => {
  const seen = await withTenant(B, (db) => many(db, "select id from drafts where agent_input is not null"));
  assert.equal(seen.length, 0);
  const r = await evaluateTenant(B, "drafting");
  assert.equal(r.cases, 0);
  assert.equal(r.verdict, "too_few_cases");
  assert.equal((await trainingRows(B)).length, 0);
});

test("export gives one masked JSON line per judged reply, with what the owner preferred", async () => {
  const rows = await trainingRows(A, { actor: "admin:test" });
  assert.equal(rows.length, MIN_CASES + 4);
  const edited = rows.find((r) => r.decision === "edited")!;
  assert.match(edited.sent!, /Mark here/);
  assert.ok(edited.editRatio! > 0.5);
  assert.equal(rows.find((r) => r.decision === "rejected")!.rejectReason, "should_not_reply");
  const jsonl = toJsonl(rows);
  assert.equal(jsonl.trim().split("\n").length, rows.length);
  assert.doesNotMatch(jsonl, /07700 ?900123|Jones/);
});

test("erasing a person, and retention, remove what their drafts were based on", async () => {
  const { phone, draft } = await enquiry("Quote for carpet on the stairs please");
  await approveDraft(A, owner(), draft.id);
  await drain();
  assert.ok((await withTenant(A, (db) => evalCases(db, 100))).some((c) => c.draftId === draft.id));
  await erasePerson(A, { phone }, "admin:test");
  const after = await withTenant(A, (db) => one(db, "select agent_input, original_body from drafts where id = $1", [draft.id]));
  assert.deepEqual([after.agent_input, after.original_body], [null, "[erased]"]);
  assert.ok(!(await withTenant(A, (db) => evalCases(db, 100))).some((c) => c.draftId === draft.id), "no longer a test case");

  await withTenant(A, (db) => db.query("update drafts set created_at = now() - interval '400 days' where id = (select id from drafts where agent_input is not null order by created_at limit 1)"));
  await taskList.retention!({} as any, {} as any);
  const old = await withTenant(A, (db) => one(db, "select count(*)::int as n from drafts where created_at < now() - interval '365 days' and agent_input is not null"));
  assert.equal(old.n, 0);
});
