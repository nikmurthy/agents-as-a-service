// Who wrote what was sent (WorkBot as written, edited by a person, a person, automatically), and goals with this
// month's progress. Real Postgres (TEST_DATABASE_URL is wiped); WhatsApp is faked.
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

const { getPool, closePool, withTenant, one, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { syncAgents } = await import("../src/cli/agents-sync.js");
const { clients } = await import("../src/integrations/index.js");
const { createTenant, connectWhatsApp, setTenantStatus } = await import("../src/onboarding.js");
const { app } = await import("../src/app.js");
const { taskList } = await import("../src/jobs/tasks.js");
const { releaseQueue } = await import("../src/jobs/queue.js");
const { approveDraft, editAndApproveDraft } = await import("../src/decisions.js");
const { sendOwnerReply } = await import("../src/owner-reply.js");
const { authorshipOf, editRatio } = await import("../src/authorship.js");
const { goalsWithProgress, saveGoal, authorshipSummary } = await import("../src/goals.js");
const { feed } = await import("../src/admin/feed.js");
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
async function say(number: string, from: string, text: string, name: string) {
  const raw = JSON.stringify(waWebhook(number, from, { type: "text", text: { body: text } }, name));
  const sig = "sha256=" + createHmac("sha256", process.env.WA_APP_SECRET!).update(raw).digest("hex");
  await app.request("/webhooks/whatsapp", { method: "POST", body: raw, headers: { "content-type": "application/json", "x-hub-signature-256": sig } });
  await drain();
}
let T: string, U: string;
let owner: { memberId: string; audit: string };
const waiting = () => withTenant(T, (db) => one<any>(db, "select * from drafts where status = 'pending_approval' order by created_at desc limit 1"));

before(async () => {
  const pool = getPool();
  await pool.query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  await syncAgents(() => {});
  T = (await createTenant({ slug: "kit-plumbing", name: "Kit Plumbing", pack: "trades", owner: { name: "Kit Brown", whatsapp: "07700 900051" } })).id;
  U = (await createTenant({ slug: "other-biz", name: "Other", pack: "trades", owner: { name: "Ola", whatsapp: "07700 900052" } })).id;
  await connectWhatsApp(T, "T_WA", "t-token");
  await setTenantStatus(T, "active");
  const m = await withTenant(T, (db) => one<{ id: string }>(db, "select id from tenant_members where role = 'owner'"));
  owner = { memberId: m!.id, audit: `member:${m!.id}` };
});
after(async () => { await releaseQueue(); await closePool(); });

test("edit size is the share of words changed", () => {
  assert.equal(editRatio("Hi Sam, thanks for getting in touch.", "Hi Sam, thanks for getting in touch."), 0);
  assert.equal(editRatio("one two three four", "one two three five"), 0.25);
  assert.deepEqual(authorshipOf({ body: "a b", original_body: "a b" }), { authorship: "agent", editRatio: 0 });
  assert.equal(authorshipOf({ body: "a c", original_body: "a b" }).authorship, "agent_edited");
  assert.equal(authorshipOf({ written_by: "human", body: "x", original_body: "x" }).authorship, "human");
  assert.equal(authorshipOf({ auto_sent: true, body: "x", original_body: "x" }).authorship, "auto");
});

test("every message sent records who wrote it and who approved it, in the thread and the audit trail", async () => {
  await say("T_WA", "+447700900601", "Hi, can you fix a dripping tap?", "Ann Lee");
  await approveDraft(T, owner, (await waiting()).id);
  await drain();

  await say("T_WA", "+447700900602", "Do you do boiler services?", "Ben Ray");
  const d = await waiting();
  await editAndApproveDraft(T, owner, d.id, d.body.replace(/\.\s*$/, "") + ". I can come on Friday morning if that suits you.");
  await drain();

  await say("T_WA", "+447700900603", "Quote for a new radiator please", "Cal Dee");
  const conv = (await withTenant(T, (db) => one<{ conversation_id: string }>(db, "select conversation_id from drafts where status = 'pending_approval'")))!.conversation_id;
  assert.equal((await sendOwnerReply(T, owner, conv, "Hi Cal, I'll pop round tomorrow to measure up. Kit")).ok, true);
  await drain();

  const out = await withTenant(T, (db) => many<any>(db,
    "select m.authorship, m.edit_ratio, m.approved_by, m.draft_id is not null as linked from messages m where direction = 'out' order by received_at"));
  assert.deepEqual(out.map((m) => m.authorship), ["agent", "agent_edited", "human"]);
  assert.equal(out[0].approved_by, owner.memberId);
  assert.ok(out[1].edit_ratio > 0 && out[1].edit_ratio < 1);
  assert.ok(out.every((m) => m.linked));

  const sent = await withTenant(T, (db) => many<any>(db, "select detail from audit_log where action = 'reply.sent' order by at"));
  assert.deepEqual(sent.map((a) => a.detail.authorship), ["agent", "agent_edited", "human"]);
  assert.ok(sent[1].detail.editedPct > 0);
  assert.ok(sent.every((a) => !JSON.stringify(a.detail).includes("Friday")), "no message text in the audit trail");

  const items = await withTenant(T, (db) => feed(db, "Europe/London"));
  const sentItems = items.filter((i) => i.authorship);
  assert.ok(sentItems.some((i) => i.authorship === "agent" && /Kit approved WorkBot's reply/.test(i.text) && /exactly as WorkBot wrote it/.test(i.why!)));
  assert.ok(sentItems.some((i) => i.authorship === "agent_edited" && /after Kit changed WorkBot's draft/.test(i.text) && i.draftId));
  assert.ok(sentItems.some((i) => i.authorship === "human" && /Kit's own reply/.test(i.text)));

  const s = await withTenant(T, (db) => authorshipSummary(db, 30));
  assert.deepEqual([s.agent, s.agentEdited, s.human, s.auto], [1, 1, 1, 0]);
});

test("who wrote it survives the wording being deleted under the retention policy", async () => {
  await withTenant(T, (db) => db.query("update messages set body = null where direction = 'out'"));
  assert.deepEqual((await withTenant(T, (db) => many<any>(db, "select authorship from messages where direction = 'out' order by received_at"))).map((m) => m.authorship),
    ["agent", "agent_edited", "human"]);
});

test("goals: progress this month from what's on record; revenue from jobs done or a typed figure", async () => {
  const tz = "Europe/London";
  await withTenant(T, async (db) => {
    await saveGoal(db, T, owner, null, { kind: "fewer_tickets", title: "Fewer messages needing me", target: 1 } as any, tz);
    await saveGoal(db, T, owner, null, { kind: "revenue", title: "£5k a month", target: 5000, job_value: 250 } as any, tz);
    await saveGoal(db, T, owner, null, { kind: "faster_replies", title: "Reply within the hour", target: 60 } as any, tz);
    await db.query("update conversations set completed_at = now() where id in (select conversation_id from drafts where status = 'sent' limit 2)");
  });
  let goals = await withTenant(T, (db) => goalsWithProgress(db, tz));
  const by = (k: string) => goals.find((g) => g.kind === k)!;
  assert.equal(by("fewer_tickets").progress.value, 2, "the edited reply and the one Kit wrote needed him");
  assert.equal(by("fewer_tickets").progress.onTrack, false);
  assert.equal(by("revenue").progress.value, 500);
  assert.equal(by("revenue").progress.estimated, true);
  assert.equal(by("revenue").progress.pct, 10);
  assert.ok(by("faster_replies").progress.value! >= 0);
  assert.equal(by("faster_replies").progress.onTrack, true);

  await withTenant(T, (db) => saveGoal(db, T, owner, by("revenue").id, { manual_value: 6200 } as any, tz));
  goals = await withTenant(T, (db) => goalsWithProgress(db, tz));
  assert.deepEqual([by("revenue").progress.value, by("revenue").progress.onTrack], [6200, true]);
  await withTenant(T, (db) => saveGoal(db, T, owner, by("revenue").id, { status: "archived" } as any, tz));
  assert.equal((await withTenant(T, (db) => goalsWithProgress(db, tz))).length, 2);
  assert.ok(await withTenant(T, (db) => one(db, "select 1 from audit_log where action = 'goal.created' and detail->>'kind' = 'revenue'")));
});

test("one business can't see or change another's goals", async () => {
  assert.deepEqual(await withTenant(U, (db) => many(db, "select * from goals")), []);
  const g = (await withTenant(T, (db) => one<{ id: string }>(db, "select id from goals limit 1")))!.id;
  const r = await withTenant(U, (db) => db.query("update goals set title = 'x' where id = $1", [g]));
  assert.equal(r.rowCount, 0);
  await assert.rejects(withTenant(U, (db) => db.query("insert into goals (tenant_id, kind, title, target) values ($1, 'custom', 'x', 1)", [T])), /row-level security/);
});
