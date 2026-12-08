// Who wrote what was sent. Every outgoing message is one of:
//   agent         WorkBot wrote it and a person approved it unchanged
//   agent_edited  WorkBot wrote it and a person changed it before approving
//   human         a person wrote it themselves (in the panel, or from their own phone)
//   auto          WorkBot wrote it and sent it on its own (an automation the owner said yes to)

export type Authorship = "agent" | "agent_edited" | "human" | "auto";

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}£$€%'’-]+/gu) ?? [];

/** Share of words changed between WorkBot's draft and what was sent: 0 = identical, 1 = entirely different. */
export function editRatio(original: string, sent: string): number {
  const a = words(original), b = words(sent);
  if (!a.length && !b.length) return 0;
  // Longest common subsequence of words (replies are short, so the table stays small).
  const n = Math.min(a.length, 2000), m = Math.min(b.length, 2000);
  let prev = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    const cur = new Array(m + 1).fill(0);
    for (let j = 1; j <= m; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    prev = cur;
  }
  return Math.round((1 - prev[m] / Math.max(n, m)) * 100) / 100;
}

export function authorshipOf(d: { written_by?: string | null; auto_sent?: boolean | null; body: string; original_body: string }): { authorship: Authorship; editRatio: number | null } {
  if (d.written_by === "human") return { authorship: "human", editRatio: null };
  if (d.auto_sent) return { authorship: "auto", editRatio: null };
  if (d.body.trim() === d.original_body.trim()) return { authorship: "agent", editRatio: 0 };
  return { authorship: "agent_edited", editRatio: Math.max(0.01, editRatio(d.original_body, d.body)) };
}

export const AUTHORSHIP_WORDS: Record<Authorship, string> = {
  agent: "Written by WorkBot, approved unchanged",
  agent_edited: "Written by WorkBot, edited by a person",
  human: "Written by a person",
  auto: "Written and sent by WorkBot automatically",
};
