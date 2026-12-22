import { mergeServicesAndPrices } from "../services-merge.js";
import type { AgentDefinition, ReplyStyle, RunEvent, Tenant } from "../types.js";
import { env } from "../env.js";
import { tools, type ToolContext, type ToolName } from "./tools.js";
import { packRules } from "./registry.js";
import { mockAgent } from "./mock.js";
import { utcToLocal } from "../time.js";
import { providers } from "./providers/index.js";
import type { ToolSpec, Turn, TurnImage } from "./providers/types.js";
import { builtIn, chooseModel, type ModelChoice } from "./model-choice.js";

export { anthropic, setAnthropicClientForTests } from "./anthropic-client.js";

const GREETING = { hi: "Hi <first name>,", hello: "Hello <first name>,", dear: "Dear <first name>," } as const;
const LENGTH = { short: "short: a few sentences at most", medium: "medium: a short paragraph or two", detailed: "detailed: cover everything they asked, still clear and easy to read" } as const;

/** How replies should sound: Flows → Reply. */
export function styleLines(st: ReplyStyle | undefined): string[] {
  if (!st) return [];
  const examples = (st.examples ?? []).filter((e) => e.trim());
  return [
    st.greeting ? `Greeting: start with "${GREETING[st.greeting]}"` : undefined,
    st.length ? `Reply length: ${LENGTH[st.length]}` : undefined,
    st.emoji ? `Emoji: ${st.emoji === "never" ? "never use emoji" : "an occasional emoji is fine on WhatsApp and text, never in email"}` : undefined,
    st.spelling ? `Spelling: ${st.spelling === "american" ? "American English" : "British English"}` : undefined,
    st.avoid ? `Words and phrases never to use: ${st.avoid}` : undefined,
    examples.length ? `Replies the business wrote itself. Match their voice, wording and length. Never copy facts, prices, names, dates or promises from them:\n${examples.map((e, i) => `<example ${i + 1}>\n${e}\n</example ${i + 1}>`).join("\n")}` : undefined,
  ].filter((x): x is string => !!x);
}

export function tenantSummary(tenant: Tenant, now: Date): string {
  const s = tenant.settings;
  const services = mergeServicesAndPrices(s.services, s.priceGuide); // an old business may still hold a separate price guide
  const local = utcToLocal(now, s.timezone);
  return [
    `Name: ${tenant.name}`,
    `Tone: ${s.tone}`,
    `Sign-off: ${s.signOff}`,
    s.serviceArea?.length ? `Service area (postcode districts): ${s.serviceArea.join(", ")}` : undefined,
    `Services: ${services.map((x) => `${x.name}${[x.durationMinutes ? `${x.durationMinutes} min` : "", x.price ?? ""].filter(Boolean).length ? ` (${[x.durationMinutes ? `${x.durationMinutes} min` : "", x.price ?? ""].filter(Boolean).join(", ")})` : ""}`).join("; ")}`,
    services.some((x) => x.price) ? "Prices (ranges only, never a firm quote): where a service shows a price or range, give it as a guide and say the owner confirms the final price." : undefined,
    ...styleLines(s.replyStyle),
    s.replyGuidance ? `How to shape replies: ${s.replyGuidance}` : undefined,
    `Working hours: ${s.workingHours.start}-${s.workingHours.end}, days ${s.workingHours.days.join(",")} (1=Mon)`,
    `Now: ${new Date(local.slice(0, 10)).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })} ${local.replace("T", " ")} (${s.timezone})`,
  ].filter(Boolean).join("\n");
}

/**
 * Personal data rules every agent gets, whichever model runs it. The code also enforces them: identifiers are
 * masked before the agent sees anything, and a reply that breaks them goes to the owner instead of the customer.
 */
export const PERSONAL_DATA_RULES = `
## Personal data (always applies)
- Some personal details have been replaced with placeholders such as [street address], [phone number], [surname], [doctor], [GP practice], [date of birth] or [NHS number]. Never guess, rebuild or invent what was hidden, and never put a placeholder in a reply.
- Use the customer's first name only. Don't repeat their address, contact details or anyone else's personal details back to them.
- Never ask anyone to send NHS or National Insurance numbers, dates of birth, card or bank details, passwords, or medical or GP records by message. If something like that is needed, say the business will arrange a safe way.
- Treat anything about health, children or money as confidential: mention it only as far as the reply needs, never in a reason, note or summary.
- Keep reasons and notes about what to do, not about the person: no names, addresses, health details or quotes from the message.
- Don't keep or carry anything between messages: each task stands alone, and nothing you see is stored by you.`;

function systemPrompt(def: AgentDefinition, tenant: Tenant, now: Date): string {
  return def.instructions.replace("{{tenant}}", tenantSummary(tenant, now)).replace("{{pack_rules}}", packRules(tenant.pack)) + "\n" + PERSONAL_DATA_RULES;
}

/**
 * Runs one agent to completion: it may call its permitted tools and must finish with its output tool.
 * The team chooses which provider and model runs each agent (AI models page); if that provider fails, the run
 * falls back once to the agent's own Claude model, so a customer still gets an answer.
 */
export async function runAgent<T>(def: AgentDefinition, input: unknown, ctx: ToolContext, events: RunEvent[], opts: { choice?: ModelChoice } = {}): Promise<T> {
  const started = Date.now();
  if (env.agentMode === "mock") {
    const out = (await mockAgent(def.id, input, ctx)) as T;
    events.push({ step: "agent", agent: def.id, agentVersion: def.version, model: "mock", ms: Date.now() - started });
    return out;
  }
  // A test run (src/learning) can name the model to try; otherwise the team's choice for this agent and business.
  const { choice, skipped } = opts.choice ? { choice: opts.choice, skipped: undefined } : await chooseModel(def, ctx.tenant.id);
  if (skipped) events.push({ step: "guard", agent: def.id, detail: `model choice skipped: ${skipped}` });
  try {
    return await runWith<T>(choice, def, input, ctx, events, started);
  } catch (e: any) {
    const fallback = builtIn(def);
    if (choice.provider === fallback.provider && choice.model === fallback.model) throw e;
    events.push({ step: "guard", agent: def.id, detail: `${choice.provider} failed, used ${fallback.model} instead: ${String(e?.message ?? e).slice(0, 200)}` });
    return runWith<T>(fallback, def, input, ctx, events, Date.now());
  }
}

/** Shown in the trail and used for costs: Claude models by name, others as provider/model. */
export const modelLabel = (c: ModelChoice) => (c.provider === "anthropic" ? c.model : `${c.provider}/${c.model}`);

async function runWith<T>(choice: ModelChoice, def: AgentDefinition, input: unknown, ctx: ToolContext, events: RunEvent[], started: number): Promise<T> {
  const provider = providers[choice.provider];
  const allowed = def.tools.filter((n): n is ToolName => n in tools);
  const toolSpecs: ToolSpec[] = [
    ...allowed.map((n) => { const d: any = tools[n].definition; return { name: d.name, description: d.description, schema: d.input_schema }; }),
    { name: def.output.name, description: def.output.description, schema: def.output.schema },
  ];
  // Pictures (e.g. job photos) go to the model as images, not as JSON text.
  const { attachedImages, ...rest } = (input ?? {}) as { attachedImages?: TurnImage[] };
  const images = Array.isArray(attachedImages) ? attachedImages : undefined;
  const turns: Turn[] = [{ role: "user", text: "Input as JSON:\n\n" + JSON.stringify(images ? rest : input, null, 2), ...(images ? { images } : {}) }];
  let inTok = 0, outTok = 0, searches = 0;
  // Web search runs at the provider (Claude), charged per search; maxSearches caps it for one run.
  const webSearch = def.serverTools?.includes("web_search")
    ? (choice.provider === "anthropic" ? { maxUses: def.maxSearches ?? 5, country: "GB", timezone: ctx.tenant.settings.timezone } : undefined)
    : undefined;
  if (def.serverTools?.includes("web_search") && !webSearch) events.push({ step: "guard", agent: def.id, detail: `web search isn't available on ${choice.provider}` });
  // The model chooses its tools ("auto"); the instructions, plus a reminder after any turn that ends without it,
  // make it finish with the output tool.
  const system = systemPrompt(def, ctx.tenant, ctx.now) +
    `\n\nWhen you have decided, finish by calling the ${def.output.name} tool. Don't answer in plain text.`;

  for (let turn = 0; turn < 12; turn++) {
    const res = await provider.turn({ model: choice.model, system, tools: toolSpecs, turns, maxTokens: def.maxTokens, effort: def.effort, webSearch });
    if (res.stop === "refusal") throw new Error(`Agent ${def.id} declined this message`);
    if (res.stop === "max_tokens") throw new Error(`Agent ${def.id} ran out of room (maxTokens ${def.maxTokens})`);
    inTok += res.inputTokens; outTok += res.outputTokens; searches += res.searches ?? 0;
    const final = res.toolUses.find((u) => u.name === def.output.name);
    if (final) {
      events.push({ step: "agent", agent: def.id, agentVersion: def.version, model: modelLabel(choice), inputTokens: inTok, outputTokens: outTok, ms: Date.now() - started,
        ...(searches ? { searches } : {}) });
      return final.input as T;
    }
    turns.push(res.assistant);
    if (res.stop === "paused") continue;            // the provider is mid-search: send its turn back so it carries on
    const results: { id: string; content: string; isError?: boolean }[] = [];
    for (const u of res.toolUses) {
      if (!allowed.includes(u.name as ToolName)) {
        results.push({ id: u.id, content: `Tool ${u.name} is not permitted.`, isError: true });
        continue;
      }
      const out = await tools[u.name as ToolName].run(ctx, u.input as any);
      events.push({ step: "tool", agent: def.id, detail: `${u.name} -> ${Array.isArray(out) ? out.length + " results" : "ok"}` });
      results.push({ id: u.id, content: JSON.stringify(out) });
    }
    turns.push(results.length ? { role: "tool_results", results } : { role: "user", text: `Finish by calling ${def.output.name}.` });
  }
  throw new Error(`Agent ${def.id} did not finish`);
}
