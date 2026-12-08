import { anthropicProvider } from "./anthropic.js";
import { openAICompatProvider } from "./openai-compat.js";
import type { ModelProvider } from "./types.js";
import { anthropic } from "../anthropic-client.js";

const env = (k: string) => process.env[k]?.trim() ?? "";

export type ProviderId = "anthropic" | "xai" | "meta" | "azure" | "openai" | "google" | "mistral";

/** What the team sees on the AI models page. `where` is a hint; the provider's own terms are what count. */
export interface ProviderInfo {
  id: ProviderId;
  name: string;
  keys: string[];
  modelHint: string;
  where: string;
  setup: string;
}

export const PROVIDER_INFO: ProviderInfo[] = [
  { id: "anthropic", name: "Claude (Anthropic)", keys: ["ANTHROPIC_API_KEY"], modelHint: "e.g. claude-sonnet-5-5",
    where: "Processed in the US; not used for training.", setup: "Claude Console → API keys." },
  { id: "xai", name: "Grok (xAI)", keys: ["XAI_API_KEY"], modelHint: "e.g. grok-4.6",
    where: "Processed in the US. Check xAI's business terms before customer data goes there.", setup: "console.x.ai → API keys." },
  { id: "meta", name: "Muse (Meta Model API)", keys: ["META_MODEL_API_KEY"], modelHint: "e.g. muse-wonder-1.0 or muse-spark-1.1",
    where: "Processed by Meta, usually in the US. Check Meta's Model API terms before customer data goes there.", setup: "dev.meta.ai → API keys." },
  { id: "azure", name: "Copilot models (Microsoft Foundry / Azure OpenAI)", keys: ["AZURE_OPENAI_ENDPOINT", "AZURE_OPENAI_API_KEY"],
    modelHint: "the deployment name you created in Foundry",
    where: "Processed in the Azure region you choose (UK South keeps it in the UK).",
    setup: "Microsoft Foundry → create a resource (e.g. UK South) → deploy a model. Endpoint looks like https://<resource>.openai.azure.com/openai/v1." },
  { id: "openai", name: "OpenAI (ChatGPT models)", keys: ["OPENAI_API_KEY"], modelHint: "a model name from your OpenAI account",
    where: "Processed by OpenAI, usually in the US.", setup: "platform.openai.com → API keys." },
  { id: "google", name: "Gemini (Google)", keys: ["GEMINI_API_KEY"], modelHint: "a Gemini model name from Google AI Studio",
    where: "Processed by Google, location not guaranteed on the standard API.", setup: "aistudio.google.com → Get API key." },
  { id: "mistral", name: "Mistral", keys: ["MISTRAL_API_KEY"], modelHint: "e.g. mistral-large-latest",
    where: "A French company; its own platform is hosted in the EU.", setup: "console.mistral.ai → API keys." },
];

export const PROVIDER_IDS = PROVIDER_INFO.map((p) => p.id);
export const providerConfigured = (id: ProviderId) => PROVIDER_INFO.find((p) => p.id === id)!.keys.every((k) => !!env(k));

/** Swap any of these for a fake in tests. */
export const providers: Record<ProviderId, ModelProvider> = {
  anthropic: anthropicProvider(anthropic),
  xai: openAICompatProvider({ name: "Grok", baseUrl: () => "https://api.x.ai/v1", apiKey: () => env("XAI_API_KEY") }),
  meta: openAICompatProvider({ name: "Muse", baseUrl: () => "https://api.meta.ai/v1", apiKey: () => env("META_MODEL_API_KEY"), reasoningEffort: true }),
  azure: openAICompatProvider({ name: "Microsoft Foundry", baseUrl: () => env("AZURE_OPENAI_ENDPOINT"), apiKey: () => env("AZURE_OPENAI_API_KEY"),
    keyHeader: "api-key", maxTokensField: "max_completion_tokens", reasoningEffort: true }),
  openai: openAICompatProvider({ name: "OpenAI", baseUrl: () => "https://api.openai.com/v1", apiKey: () => env("OPENAI_API_KEY"),
    maxTokensField: "max_completion_tokens", reasoningEffort: true }),
  google: openAICompatProvider({ name: "Gemini", baseUrl: () => "https://generativelanguage.googleapis.com/v1beta/openai", apiKey: () => env("GEMINI_API_KEY") }),
  mistral: openAICompatProvider({ name: "Mistral", baseUrl: () => "https://api.mistral.ai/v1", apiKey: () => env("MISTRAL_API_KEY") }),
};
