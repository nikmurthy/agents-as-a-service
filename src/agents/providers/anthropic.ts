import type Anthropic from "@anthropic-ai/sdk";
import type { ModelProvider, Turn } from "./types.js";

function toMessages(turns: Turn[]): Anthropic.MessageParam[] {
  return turns.map((t): Anthropic.MessageParam => {
    if (t.role === "user") return { role: "user", content: t.images?.length
      ? [...t.images.map((i) => ({ type: "image" as const, source: { type: "base64" as const, media_type: i.mediaType, data: i.data } })), { type: "text" as const, text: t.text }]
      : t.text };
    if (t.role === "tool_results") {
      return { role: "user", content: t.results.map((r) => ({ type: "tool_result" as const, tool_use_id: r.id, content: r.content, ...(r.isError ? { is_error: true } : {}) })) };
    }
    return { role: "assistant", content: (t.raw as Anthropic.ContentBlockParam[]) ?? [
      ...(t.text ? [{ type: "text" as const, text: t.text }] : []),
      ...t.toolUses.map((u) => ({ type: "tool_use" as const, id: u.id, name: u.name, input: u.input })),
    ] };
  });
}

/** Claude, through Anthropic's own API. */
export function anthropicProvider(client: () => Anthropic): ModelProvider {
  return {
    async turn(req) {
      // Current models reject a forced tool_choice ("tool"/"any"), so the model chooses ("auto").
      const res = await client().messages.create({
        model: req.model, max_tokens: req.maxTokens, system: req.system, tool_choice: { type: "auto" },
        tools: [
          ...req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema as any })),
          ...(req.webSearch ? [{ type: "web_search_20250305", name: "web_search", max_uses: req.webSearch.maxUses,
            ...(req.webSearch.country || req.webSearch.timezone ? { user_location: { type: "approximate",
              ...(req.webSearch.country ? { country: req.webSearch.country } : {}), ...(req.webSearch.timezone ? { timezone: req.webSearch.timezone } : {}) } } : {}) }] : []),
        ],
        messages: toMessages(req.turns),
        ...(req.effort ? { output_config: { effort: req.effort } } : {}),
      } as Anthropic.MessageCreateParamsNonStreaming);
      const toolUses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use").map((b) => ({ id: b.id, name: b.name, input: b.input }));
      const text = res.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("\n") || undefined;
      const reason = res.stop_reason as string;
      const stop = reason === "refusal" ? "refusal" : reason === "max_tokens" ? "max_tokens" : reason === "pause_turn" ? "paused" : "done";
      const searches = (res.usage as any).server_tool_use?.web_search_requests ?? 0;
      return { stop, text, toolUses, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens, searches,
        assistant: { role: "assistant", text, toolUses, raw: res.content } };
    },
  };
}
