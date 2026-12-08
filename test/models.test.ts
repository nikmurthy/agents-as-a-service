// Swapping which AI runs each agent: Claude by default, a platform-wide choice per agent, a per-business override,
// and a fall back to Claude if the chosen provider fails. Real Postgres; providers are recorded fakes.
import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "live";
process.env.ANTHROPIC_API_KEY = "test";
process.env.XAI_API_KEY = "xai-test";
process.env.META_MODEL_API_KEY = "meta-test";
process.env.AZURE_OPENAI_ENDPOINT = "https://hwb-uk.openai.azure.com/openai/v1";
process.env.AZURE_OPENAI_API_KEY = "azure-test";
delete process.env.MISTRAL_API_KEY;

const { getPool, closePool, withTenant, withAdmin, one } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { syncAgents } = await import("../src/cli/agents-sync.js");
const { createTenant } = await import("../src/onboarding.js");
const { loadTenant } = await import("../src/tenants.js");
const { configAgents } = await import("../src/agents/registry.js");
const { runAgent, setAnthropicClientForTests } = await import("../src/agents/runner.js");
const { setAgentModel, chooseModel, clearModelCacheForTests } = await import("../src/agents/model-choice.js");
const { openAICompatProvider } = await import("../src/agents/providers/openai-compat.js");

const triage = configAgents().find((a) => a.id === "triage")!;
const OUT = { intent: "new_job_enquiry", urgency: "normal", nextStep: "answer", needsHuman: false, reason: "test", service: null, flags: [] };

// Claude, faked: always finishes straight away.
const claudeCalls: any[] = [];
setAnthropicClientForTests({ messages: { create: async (req: any) => {
  claudeCalls.push(req);
  return { stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: "tool_use", id: "c1", name: triage.output.name, input: OUT }] };
} } } as any);

// Every OpenAI-style provider, faked at fetch: first a tool call that isn't the output, then the output.
type Call = { url: string; headers: Record<string, string>; body: any };
let calls: Call[] = [];
let failHost = "";
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: any, init: any) => {
  const c = { url: String(url), headers: init.headers, body: JSON.parse(init.body) };
  calls.push(c);
  if (failHost && c.url.includes(failHost)) return new Response(JSON.stringify({ error: { message: "overloaded" } }), { status: 503 });
  const round = c.body.messages.filter((m: any) => m.role === "tool").length;
  const call = round === 0
    ? { id: "t1", type: "function", function: { name: "not_allowed_tool", arguments: "{}" } }
    : { id: "t2", type: "function", function: { name: triage.output.name, arguments: JSON.stringify(OUT) } };
  return new Response(JSON.stringify({ choices: [{ finish_reason: "tool_calls", message: { role: "assistant", content: null, tool_calls: [call] } }], usage: { prompt_tokens: 20, completion_tokens: 7 } }), { status: 200 });
}) as any;

let A: string, B: string;
const ctx = async (t: string) => ({ tenant: await withTenant(t, (db) => loadTenant(db, t)), now: new Date(), db: undefined as any }) as any;

before(async () => {
  const pool = getPool();
  await pool.query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  await syncAgents(() => {});
  A = (await createTenant({ slug: "a-models", name: "A", pack: "trades", owner: { name: "A", whatsapp: "07700 900041" } })).id;
  B = (await createTenant({ slug: "b-models", name: "B", pack: "trades", owner: { name: "B", whatsapp: "07700 900042" } })).id;
});
afterEach(() => { calls = []; claudeCalls.length = 0; failHost = ""; });
after(async () => { globalThis.fetch = realFetch; setAnthropicClientForTests(undefined); await closePool(); });

test("nothing set: every agent runs on its built-in Claude model", async () => {
  const events: any[] = [];
  assert.deepEqual(await runAgent(triage, { text: "hi" }, await ctx(A), events), OUT);
  assert.equal(claudeCalls.length, 1);
  assert.equal(claudeCalls[0].model, triage.model);
  assert.equal(calls.length, 0);
  assert.equal(events.at(-1).model, triage.model);
});

test("a platform default moves an agent to Grok for everyone; tools and their results go back in OpenAI's shape", async () => {
  await setAgentModel("triage", { provider: "xai", model: "grok-4.6" }, null, "nik@platform.example");
  const events: any[] = [];
  assert.deepEqual(await runAgent(triage, { text: "hi" }, await ctx(B), events), OUT);
  assert.equal(claudeCalls.length, 0);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://api.x.ai/v1/chat/completions");
  assert.equal(calls[0].headers.Authorization, "Bearer xai-test");
  assert.equal(calls[0].body.model, "grok-4.6");
  assert.equal(calls[0].body.messages[0].role, "system");
  assert.ok(calls[0].body.tools.some((t: any) => t.function.name === triage.output.name));
  const second = calls[1].body.messages;
  assert.equal(second.at(-2).tool_calls[0].function.name, "not_allowed_tool");
  assert.deepEqual({ role: second.at(-1).role, id: second.at(-1).tool_call_id }, { role: "tool", id: "t1" });
  assert.match(second.at(-1).content, /not permitted/, "the code still decides which tools an agent may use");
  assert.equal(events.at(-1).model, "xai/grok-4.6");
  assert.deepEqual([events.at(-1).inputTokens, events.at(-1).outputTokens], [40, 14]);
  const a = await withAdmin((db) => one(db, "select actor, detail from audit_log where action = 'platform.agent_model' order by at desc limit 1"));
  assert.deepEqual(a.detail, { provider: "xai", model: "grok-4.6", scope: "platform" });
});

test("one business can be moved to another provider (Muse) while everyone else stays on the default", async () => {
  await setAgentModel("triage", { provider: "meta", model: "muse-wonder-1.0" }, A, "nik@platform.example");
  clearModelCacheForTests();
  assert.equal((await chooseModel(triage, A)).choice.provider, "meta");
  assert.equal((await chooseModel(triage, B)).choice.provider, "xai");
  await runAgent(triage, { text: "hi" }, await ctx(A), []);
  assert.equal(calls[0].url, "https://api.meta.ai/v1/chat/completions");
  assert.equal(calls[0].body.reasoning_effort, triage.effort, "Muse gets the agent's effort");
  await setAgentModel("triage", null, A, "nik@platform.example");
  assert.equal((await chooseModel(triage, A)).choice.provider, "xai", "cleared: back to the default");
});

test("Microsoft Foundry uses its own address and api-key header; a provider with no key is skipped for Claude", async () => {
  await setAgentModel("triage", { provider: "azure", model: "hwb-gpt-deployment" }, null, "nik@platform.example");
  await runAgent(triage, { text: "hi" }, await ctx(B), []);
  assert.equal(calls[0].url, "https://hwb-uk.openai.azure.com/openai/v1/chat/completions");
  assert.equal(calls[0].headers["api-key"], "azure-test");
  assert.equal(calls[0].body.max_completion_tokens, triage.maxTokens);

  await setAgentModel("triage", { provider: "mistral", model: "mistral-large-latest" }, null, "nik@platform.example");
  const events: any[] = [];
  await runAgent(triage, { text: "hi" }, await ctx(B), events);
  assert.equal(calls.length, 2, "only the earlier Azure calls");
  assert.equal(claudeCalls.length, 1);
  assert.match(events.find((e) => e.step === "guard").detail, /mistral has no key set/);
});

test("if the chosen provider fails, the run falls back to Claude and says so in the trail", async () => {
  await setAgentModel("triage", { provider: "xai", model: "grok-4.6" }, null, "nik@platform.example");
  failHost = "api.x.ai";
  const events: any[] = [];
  assert.deepEqual(await runAgent(triage, { text: "hi" }, await ctx(B), events), OUT);
  assert.equal(claudeCalls.length, 1);
  assert.match(events.find((e) => e.step === "guard").detail, /xai failed, used .* instead: Grok 503: overloaded/);
});

test("the OpenAI-style client turns a cut-off or refused answer into the same stops as Claude", async () => {
  const p = openAICompatProvider({ name: "X", baseUrl: () => "https://x.example/v1", apiKey: () => "k" });
  for (const [finish, stop] of [["length", "max_tokens"], ["content_filter", "refusal"], ["stop", "done"]] as const) {
    globalThis.fetch = (async () => new Response(JSON.stringify({ choices: [{ finish_reason: finish, message: { content: "hello" } }] }), { status: 200 })) as any;
    assert.equal((await p.turn({ model: "m", system: "s", tools: [], turns: [{ role: "user", text: "hi" }], maxTokens: 10 })).stop, stop);
  }
  await assert.rejects(openAICompatProvider({ name: "Y", baseUrl: () => "https://y.example", apiKey: () => "" })
    .turn({ model: "m", system: "s", tools: [], turns: [], maxTokens: 10 }), /Y has no API key set/);
});
