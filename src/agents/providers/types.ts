// One shape for every AI provider, so any agent can run on any of them. The runner speaks this; each provider
// translates it to its own API (Anthropic Messages, or OpenAI-style Chat Completions for the rest).

export interface ToolSpec { name: string; description: string; schema: Record<string, unknown> }
export interface ToolUse { id: string; name: string; input: any }

/** A picture sent with the first user turn (base64, JPEG/PNG/WebP). */
export interface TurnImage { mediaType: "image/jpeg" | "image/png" | "image/webp"; data: string }

export type Turn =
  | { role: "user"; text: string; images?: TurnImage[] }
  | { role: "assistant"; text?: string; toolUses: ToolUse[]; raw?: unknown }   // raw: the provider's own form, replayed as is
  | { role: "tool_results"; results: { id: string; content: string; isError?: boolean }[] };

export interface TurnRequest {
  model: string;
  system: string;
  tools: ToolSpec[];
  turns: Turn[];
  maxTokens: number;
  effort?: "low" | "medium" | "high";
  /** Let the provider search the web itself (Claude only for now). Ignored by providers that can't. */
  webSearch?: { maxUses: number; country?: string; timezone?: string };
}

export interface TurnResponse {
  /** "paused": the provider stopped mid-way through its own tool use (e.g. a long web search) and wants to carry on. */
  stop: "done" | "max_tokens" | "refusal" | "paused";
  text?: string;
  toolUses: ToolUse[];
  inputTokens: number;
  outputTokens: number;
  /** Web searches the provider ran in this turn (charged per search). */
  searches?: number;
  /** What to append to the conversation for the next turn. */
  assistant: Turn;
}

export interface ModelProvider {
  turn(req: TurnRequest): Promise<TurnResponse>;
}

export class ProviderError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}
