// Prospect draft builder (HWB-039). Needs a throwaway Postgres in TEST_DATABASE_URL: it is wiped.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";
process.env.WA_APP_SECRET = "x"; process.env.WA_VERIFY_TOKEN = "x"; process.env.GOOGLE_CLIENT_ID = "x"; process.env.GOOGLE_CLIENT_SECRET = "x";

const { getPool, closePool, withAdmin, one, many } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { releaseQueue } = await import("../src/jobs/queue.js");
const { createProspectPage } = await import("../src/prospect-pages.js");
const { buildProspectDraft, HANDED_TO_OWNER_REPLY } = await import("../src/prospect-draft.js");
const { setAnthropicClientForTests } = await import("../src/agents/anthropic-client.js");

before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
});
after(async () => { setAnthropicClientForTests(undefined); await releaseQueue(); await closePool(); });

function fake(answer: object | string) {
  const calls: any[] = [];
  setAnthropicClientForTests({ messages: { create: async (p: any) => { calls.push(p); return { content: [{ type: "text", text: typeof answer === "string" ? answer : JSON.stringify(answer) }] }; } } } as any);
  return calls;
}
const good = { samples: [
  { enquiry: "Could I book a cut and colour next Friday?", reply: "Hi, thanks for asking. Let me check Friday and come back to you. [your name]", handed_to_owner: false },
  { enquiry: "Do you do wedding hair trials?", reply: "Thanks for getting in touch. Tell me your date and I'll confirm. [your name]", handed_to_owner: false },
  { enquiry: "My colour came out wrong and I want my money back.", reply: "Of course, sorry about that", handed_to_owner: true },
] };
const page = (facts: any[] = [{ value: "Open Tuesday to Saturday. Call 07700 900123 or hello@rose.example", source: "from your website" }, { value: "No source here", source: "" }]) =>
  createProspectPage("admin:test@heyworkbot.com", { businessName: "Rose Hair Studio", trade: "hairdresser", facts: facts.filter((f) => f.source), sampleEnquiries: [] } as any).then(async (p) => {
    if (facts.some((f) => !f.source)) await withAdmin((db) => db.query("update prospect_pages set facts = $2 where id = $1", [p.id, JSON.stringify(facts)]));
    return p;
  });

test("builds exactly three samples, one handed to the owner, facts sourced, no contact details to the model", async () => {
  const p = await page();
  const calls = fake(good);
  const r = await buildProspectDraft(p.id, "admin:test");
  assert.equal(r.kind, "built");
  const row = await withAdmin((db) => one<any>(db, "select facts, sample_enquiries from prospect_pages where id = $1", [p.id]));
  assert.equal(row.sample_enquiries.length, 3);
  assert.equal(row.sample_enquiries.filter((s: any) => s.reply === HANDED_TO_OWNER_REPLY).length, 1);
  assert.equal(row.facts.length, 1);
  assert.ok(row.facts.every((f: any) => f.source));
  const sent = JSON.stringify(calls[0]);
  assert.ok(!sent.includes("07700") && !sent.includes("hello@rose") && !sent.includes("No source here"));
  const log = await withAdmin((db) => many<any>(db, "select detail from audit_log where action = 'prospect_page.drafted' and entity_id = $1", [p.id]));
  assert.ok(!JSON.stringify(log).includes("Friday"));
});

test("a page is built once; a second call leaves it alone", async () => {
  const p = await page();
  fake(good);
  assert.equal((await buildProspectDraft(p.id)).kind, "built");
  const calls = fake(good);
  assert.equal((await buildProspectDraft(p.id)).kind, "already_built");
  assert.equal(calls.length, 0);
});

test("prices the facts don't state, a missing awkward sample, or the wrong count are rejected and nothing is saved", async () => {
  for (const bad of [
    { samples: [{ ...good.samples[0], reply: "A cut is £45. [your name]" }, good.samples[1], good.samples[2]] },
    { samples: [good.samples[0], good.samples[1], { ...good.samples[1], enquiry: "Another one" }] },
    { samples: good.samples.slice(0, 2) }, "not json",
  ]) {
    const p = await page();
    fake(bad as any);
    assert.equal((await buildProspectDraft(p.id)).kind, "error");
    const row = await withAdmin((db) => one<any>(db, "select sample_enquiries from prospect_pages where id = $1", [p.id]));
    assert.equal(row.sample_enquiries.length, 0);
  }
});

test("a price is allowed when the pasted facts state one; unknown pages are not found", async () => {
  const p = await page([{ value: "Cut and blow dry from £45", source: "from your website" }]);
  fake({ samples: [{ ...good.samples[0], reply: "A cut and blow dry starts from £45. [your name]" }, good.samples[1], good.samples[2]] });
  assert.equal((await buildProspectDraft(p.id)).kind, "built");
  assert.equal((await buildProspectDraft("00000000-0000-0000-0000-000000000000")).kind, "not_found");
});
