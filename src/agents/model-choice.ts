import { one, withAdmin } from "../db.js";
import { audit } from "../audit.js";
import type { AgentDefinition } from "../types.js";
import { PROVIDER_IDS, providerConfigured, type ProviderId } from "./providers/index.js";

// Which AI provider and model runs each agent: a platform default per agent, and overrides for single businesses,
// set by the team on the AI models page. Nothing set = the agent's own definition (Claude).
// Kept in platform_settings (key "agent_models"), which only the platform role can read.

export interface ModelChoice { provider: ProviderId; model: string }
export interface AgentModels { defaults: Record<string, ModelChoice>; businesses: Record<string, Record<string, ModelChoice>> }

const EMPTY: AgentModels = { defaults: {}, businesses: {} };
let cache: { at: number; value: AgentModels } | undefined;

export async function agentModels(): Promise<AgentModels> {
  if (cache && Date.now() - cache.at < 30_000) return cache.value;
  let row: { value: AgentModels } | undefined;
  try {
    row = await withAdmin((db) => one<{ value: AgentModels }>(db, "select value from platform_settings where key = 'agent_models'"));
  } catch (e: any) {
    // Can't read the choices: run on the built-in models rather than fail the customer's enquiry.
    console.warn("agent model choices unavailable, using built-in models:", String(e?.message ?? e).slice(0, 120));
    return EMPTY;
  }
  const value = { ...EMPTY, ...(row?.value ?? {}) };
  cache = { at: Date.now(), value };
  return value;
}

/** The agent's own model (Claude), with the MODEL_<AGENT> setting still able to change it. */
export const builtIn = (def: AgentDefinition): ModelChoice => ({ provider: "anthropic", model: process.env[`MODEL_${def.id.toUpperCase()}`] ?? def.model });

/** The provider and model for this agent and business: business override, then platform default, then built in. */
export async function chooseModel(def: AgentDefinition, tenantId: string): Promise<{ choice: ModelChoice; from: "business" | "platform" | "built-in"; skipped?: string }> {
  const m = await agentModels();
  const picked: [ModelChoice | undefined, "business" | "platform"][] = [[m.businesses[tenantId]?.[def.id], "business"], [m.defaults[def.id], "platform"]];
  for (const [c, from] of picked) {
    if (!c) continue;
    if (!providerConfigured(c.provider)) return { choice: builtIn(def), from: "built-in", skipped: `${c.provider} has no key set` };
    return { choice: c, from };
  }
  return { choice: builtIn(def), from: "built-in" };
}

/** Sets (or clears, with null) the model for one agent, platform-wide or for one business. Audited. */
export async function setAgentModel(agent: string, choice: ModelChoice | null, tenantId: string | null, adminEmail: string): Promise<void> {
  if (choice && !PROVIDER_IDS.includes(choice.provider)) throw new Error("Unknown provider");
  await withAdmin(async (db) => {
    const cur = { ...EMPTY, ...((await one<{ value: AgentModels }>(db, "select value from platform_settings where key = 'agent_models' for update"))?.value ?? {}) };
    if (tenantId) {
      const b = { ...(cur.businesses[tenantId] ?? {}) };
      if (choice) b[agent] = choice; else delete b[agent];
      cur.businesses = { ...cur.businesses, [tenantId]: b };
      if (!Object.keys(b).length) delete cur.businesses[tenantId];
    } else {
      cur.defaults = { ...cur.defaults };
      if (choice) cur.defaults[agent] = choice; else delete cur.defaults[agent];
    }
    await db.query(
      `insert into platform_settings (key, value, updated_by) values ('agent_models', $1, $2)
       on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`,
      [cur, `admin:${adminEmail}`]);
    await audit(db, { tenantId, actor: `admin:${adminEmail}`, action: "platform.agent_model", entity: "agent", entityId: agent,
      detail: { provider: choice?.provider ?? null, model: choice?.model ?? null, scope: tenantId ? "business" : "platform" } });
  });
  cache = undefined;
}

export function clearModelCacheForTests() { cache = undefined; }
