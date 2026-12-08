// One shape for every AI provider, so any agent can run on any of them. The runner speaks this; each provider
// translates it to its own API (Anthropic Messages, or OpenAI-style Chat Completions for the rest).

export interface ToolSpec { name: string; description: string; schema: Record<string, unknown> }
export interface ToolUse { id: string; name: string; input: any }

export type Turn =
  | { role: "user"; text: string }
  | { role: "assistant"; text?: string; toolUses: ToolUse[]; raw?: unknown }   // raw: the provider's own form, replayed as is
  | { role: "tool_results"; results: { id: string; content: string; isError?: boolean }[] };

export interface TurnRequest {
  model: string;
  system: string;
  tools: ToolSpec[];
  turns: Turn[];
  maxTokens: number;
  effort?: "low" | "medium" | "high";
}

export interface TurnResponse {
  stop: "done" | "max_tokens" | "refusal";
  text?: string;
  toolUses: ToolUse[];
  inputTokens: number;
  outputTokens: number;
  /** What to append to the conversation for the next turn. */
  assistant: Turn;
}

export interface ModelProvider {
  turn(req: TurnRequest): Promise<TurnResponse>;
}

export class ProviderError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}
