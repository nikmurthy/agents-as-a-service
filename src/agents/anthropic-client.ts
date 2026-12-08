import Anthropic from "@anthropic-ai/sdk";
import { env } from "../env.js";

let client: Anthropic | undefined;
export const anthropic = () => (client ??= new Anthropic({ apiKey: env.anthropicApiKey }));
/** Tests only: swap in a fake client. */
export function setAnthropicClientForTests(c: Anthropic | undefined) { client = c; }
