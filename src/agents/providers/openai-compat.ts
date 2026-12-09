import type { ModelProvider, Turn } from "./types.js";
import { ProviderError } from "./types.js";

// OpenAI-style Chat Completions: spoken by OpenAI, xAI (Grok), Meta's Model API (Muse), Microsoft Foundry
// (Azure OpenAI), Google Gemini's OpenAI-compatible endpoint and Mistral. Only the address, the key header and a
// couple of parameter names differ, so one client serves them all.

export interface CompatConfig {
  name: string;                              // for error messages
  baseUrl: () => string;                     // e.g. https://api.x.ai/v1 (no trailing slash)
  apiKey: () => string;
  keyHeader?: "bearer" | "api-key";          // Azure takes "api-key"; everyone takes a bearer token
  maxTokensField?: "max_tokens" | "max_completion_tokens";
  reasoningEffort?: boolean;                 // send reasoning_effort for "low"/"medium"/"high"
}

function toMessages(system: string, turns: Turn[]): any[] {
  const out: any[] = [{ role: "system", content: system }];
  for (const t of turns) {
    if (t.role === "user") out.push({ role: "user", content: t.images?.length
      ? [...t.images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mediaType};base64,${i.data}` } })), { type: "text", text: t.text }]
      : t.text });
    else if (t.role === "tool_results") for (const r of t.results) out.push({ role: "tool", tool_call_id: r.id, content: r.isError ? `Error: ${r.content}` : r.content });
    else out.push({
      role: "assistant", content: t.text ?? (t.toolUses.length ? null : ""),
      ...(t.toolUses.length ? { tool_calls: t.toolUses.map((u) => ({ id: u.id, type: "function", function: { name: u.name, arguments: JSON.stringify(u.input ?? {}) } })) } : {}),
    });
  }
  return out;
}

function parseArgs(s: string | undefined): any {
  if (!s) return {};
  try { return JSON.parse(s); } catch { throw new ProviderError("The model returned tool arguments that aren't valid JSON"); }
}

export function openAICompatProvider(cfg: CompatConfig): ModelProvider {
  return {
    async turn(req) {
      const key = cfg.apiKey();
      if (!key) throw new ProviderError(`${cfg.name} has no API key set`);
      const body: Record<string, unknown> = {
        model: req.model,
        messages: toMessages(req.system, req.turns),
        tools: req.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.schema } })),
        tool_choice: "auto",
        [cfg.maxTokensField ?? "max_tokens"]: req.maxTokens,
        ...(cfg.reasoningEffort && req.effort ? { reasoning_effort: req.effort } : {}),
      };
      const res = await fetch(`${cfg.baseUrl().replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(cfg.keyHeader === "api-key" ? { "api-key": key } : { Authorization: `Bearer ${key}` }) },
        body: JSON.stringify(body),
      });
      const json: any = await res.json().catch(() => ({}));
      if (!res.ok) throw new ProviderError(`${cfg.name} ${res.status}: ${String(json?.error?.message ?? json?.message ?? "request failed").slice(0, 300)}`, res.status);
      const choice = json.choices?.[0];
      if (!choice) throw new ProviderError(`${cfg.name} returned no answer`);
      const msg = choice.message ?? {};
      const toolUses = (msg.tool_calls ?? []).filter((c: any) => c.type === "function" || c.function)
        .map((c: any) => ({ id: String(c.id), name: String(c.function.name), input: parseArgs(c.function.arguments) }));
      const text = typeof msg.content === "string" && msg.content.trim() ? msg.content : undefined;
      const stop = choice.finish_reason === "length" ? "max_tokens" : choice.finish_reason === "content_filter" || msg.refusal ? "refusal" : "done";
      return {
        stop, text, toolUses,
        inputTokens: Number(json.usage?.prompt_tokens ?? 0), outputTokens: Number(json.usage?.completion_tokens ?? 0),
        assistant: { role: "assistant", text, toolUses },
      };
    },
  };
}
