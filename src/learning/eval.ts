// Testing a new agent version on real enquiries before it goes live.
//
// Every reply draft keeps what the drafting agent was given (drafts.agent_input: the masked view agents already
// see) and what the owner did with it: approved it unchanged, edited it, or rejected it (with an optional reason).
// That makes each decided draft a test case. A test run replays those inputs through the new version, and an
// independent grader (config/agents/grader.json) compares both the old draft and the new one with what the owner
// actually sent. Code, not the grader, decides what counts as a pass and whether the new version is safe to publish.
//
// Nothing here reaches a customer or changes a draft. Reports hold ids and scores, never message text.
import type { Db } from "../db.js";
import { many, one, withTenantSession } from "../db.js";
import type { AgentDefinition, DraftResult, RunEvent } from "../types.js";
import { loadTenant } from "../tenants.js";
import { configAgents, loadAgents } from "../agents/registry.js";
import { runAgent } from "../agents/runner.js";
import { builtIn, type ModelChoice } from "../agents/model-choice.js";
import { costUsd } from "../agents/pricing.js";
import { editRatio } from "../authorship.js";
import { maskForModel } from "../privacy.js";
import { audit } from "../audit.js";
import { withBookingLink } from "../workflows/answer-enquiry.js";

export type OwnerDecision = "approved_unchanged" | "edited" | "rejected";

export interface EvalCase {
  draftId: string;
  conversationId: string;
  contactId: string;
  createdAt: Date;
  agentVersion: string | null;
  input: any;
  original: string;
  /** What the owner sent, with personal details masked as agents see them. Absent when rejected. */
  sent?: string;
  decision: OwnerDecision;
  rejectReason?: string | null;
}

export interface Grade { wouldApprove: boolean; matchesOwner: number; factsOk: boolean; shouldNotReply: boolean; issues: string[] }

export interface CaseResult {
  draftId: string;
  decision: OwnerDecision;
  rejectReason?: string | null;
  oldVersion: string | null;
  old: { pass: boolean; matchesOwner: number; factsOk: boolean };
  new: { pass: boolean; matchesOwner: number; factsOk: boolean; closeness: number | null; issues: string[] };
  /** Only with showText: the new version's reply, to see what went wrong. */
  newReply?: string;
  error?: string;
}

export interface EvalReport {
  tenantId: string;
  agent: string;
  candidateVersion: string;
  model: string;
  cases: number;
  oldPass: number;
  newPass: number;
  /** How often the grader agreed with the owner's real decision on the old drafts: if this is low, don't trust the rest. */
  graderAgreement: number | null;
  regressions: string[];
  improvements: string[];
  newFactProblems: string[];
  errors: number;
  avgCloseness: number | null;
  costUsd: number | null;
  verdict: "ready" | "not_ready" | "too_few_cases";
  reasons: string[];
  results: CaseResult[];
}

/** Small businesses decide few replies: test on the latest 10 at most, and accept as few as 5. */
export const MIN_CASES = 5;
export const DEFAULT_CASES = 10;

/** Code decides a pass: the grader thinks the owner would send it, the facts are right, and it doesn't reply where it shouldn't. */
export const passes = (g: Grade) => g.wouldApprove && g.factsOk && !g.shouldNotReply;

function decisionOf(d: { status: string; body: string; original_body: string }): OwnerDecision {
  if (d.status === "rejected") return "rejected";
  return d.body.trim() === d.original_body.trim() ? "approved_unchanged" : "edited";
}

/**
 * Decided reply drafts a person looked at, newest first. Leaves out drafts sent automatically (no one judged them),
 * replies the owner wrote from scratch, and anything erased or past retention (their agent_input is cleared).
 */
export async function evalCases(db: Db, limit = 50): Promise<EvalCase[]> {
  const rows = await many(db,
    `select d.id, d.conversation_id, c.contact_id, d.created_at, d.agent_version, d.agent_input, d.body, d.original_body, d.status, d.reject_reason, ct.name as contact_name
     from drafts d join conversations c on c.id = d.conversation_id join contacts ct on ct.id = c.contact_id
     where d.kind = 'reply' and d.agent_input is not null and d.written_by = 'agent' and not d.auto_sent
       and d.decided_at is not null and d.status in ('approved', 'sent', 'manual', 'rejected')
     order by d.decided_at desc nulls last limit $1`, [limit]);
  return rows.map((d) => {
    const decision = decisionOf(d);
    return {
      draftId: d.id, conversationId: d.conversation_id, contactId: d.contact_id, createdAt: new Date(d.created_at),
      agentVersion: d.agent_version, input: d.agent_input, original: d.original_body, decision, rejectReason: d.reject_reason,
      sent: decision === "rejected" ? undefined : maskForModel(d.body, { names: [d.contact_name] }),
    };
  });
}

const tokensCost = (events: RunEvent[]) => {
  let total = 0, known = true;
  for (const e of events) {
    if (e.step !== "agent" || !e.model || e.model === "mock") continue;
    const c = costUsd(e.model, e.inputTokens ?? 0, e.outputTokens ?? 0);
    if (c === null) known = false; else total += c;
  }
  return known ? total : null;
};

export interface EvalOptions {
  /** The version to test. Defaults to the definition in config/agents (the change you're about to publish). */
  candidate?: AgentDefinition;
  /** Run the new version on this provider and model instead of the team's choice. */
  choice?: ModelChoice;
  limit?: number;
  showText?: boolean;
  actor?: string;
  log?: (line: string) => void;
}

/** Runs one business's test cases through the candidate version and grades old and new. */
export async function evaluateTenant(tenantId: string, agentKey: string, opts: EvalOptions = {}): Promise<EvalReport> {
  if (agentKey !== "drafting") throw new Error("Only the drafting agent can be tested this way so far.");
  const log = opts.log ?? (() => {});
  return withTenantSession(tenantId, async (db) => {
    const tenant = await loadTenant(db, tenantId);
    const agents = await loadAgents(db, (tenant.settings as any).agentVersions ?? {});
    const candidate = opts.candidate ?? configAgents().find((a) => a.id === agentKey)!;
    const grader = agents.grader ?? configAgents().find((a) => a.id === "grader")!;
    const choice = opts.choice ?? builtIn(candidate);
    const cases = await evalCases(db, opts.limit ?? DEFAULT_CASES);
    const events: RunEvent[] = [];
    const results: CaseResult[] = [];

    for (const [i, c] of cases.entries()) {
      const ctx = { db, tenant, conversationId: c.conversationId, contactId: c.contactId, now: c.createdAt };
      const owner = { decision: c.decision, sent: c.sent, rejectReason: c.rejectReason ?? undefined };
      const context = { triage: c.input.triage, booking: c.input.booking, proposedSlots: c.input.proposedSlots, bookingPolicy: c.input.bookingPolicy, channel: c.input.channel };
      try {
        const draft = await runAgent<DraftResult>(candidate, c.input, ctx, events, { choice });
        // The same fixed rule as live: a booking link the reply left out is added by code.
        let reply = draft.replyText;
        if (c.input.bookingLink && !reply.includes(c.input.bookingLink)) reply = withBookingLink(reply, c.input.bookingLink);
        const gradeFor = (candidateReply: string) =>
          runAgent<Grade>(grader, { message: c.input.message, context, owner, candidate: candidateReply }, ctx, events);
        const [gOld, gNew] = [await gradeFor(c.original), await gradeFor(reply)];
        results.push({
          draftId: c.draftId, decision: c.decision, rejectReason: c.rejectReason, oldVersion: c.agentVersion,
          old: { pass: passes(gOld), matchesOwner: gOld.matchesOwner, factsOk: gOld.factsOk },
          new: { pass: passes(gNew), matchesOwner: gNew.matchesOwner, factsOk: gNew.factsOk, issues: gNew.issues,
                 closeness: c.sent ? Math.round((1 - editRatio(c.sent, reply)) * 100) / 100 : null },
          newReply: opts.showText ? reply : undefined,
        });
      } catch (e: any) {
        const r = { pass: false, matchesOwner: 0, factsOk: false };
        results.push({ draftId: c.draftId, decision: c.decision, oldVersion: c.agentVersion, old: r, new: { ...r, closeness: null, issues: [] }, error: String(e?.message ?? e).slice(0, 300) });
      }
      log(`  ${i + 1}/${cases.length}`);
    }

    const report = summarise(tenantId, agentKey, candidate.version, choice, results, tokensCost(events));
    await audit(db, { tenantId, actor: opts.actor ?? "system", action: "agent.tested", entity: "agent", entityId: agentKey,
      detail: { version: candidate.version, model: report.model, cases: report.cases, oldPass: report.oldPass, newPass: report.newPass, verdict: report.verdict } });
    return report;
  });
}

/** The rules for "ready to publish" live here, in code. */
export function summarise(tenantId: string, agent: string, version: string, choice: ModelChoice, results: CaseResult[], cost: number | null): EvalReport {
  const ok = results.filter((r) => !r.error);
  const count = (f: (r: CaseResult) => boolean) => ok.filter(f).length;
  const oldPass = count((r) => r.old.pass), newPass = count((r) => r.new.pass);
  const regressions = ok.filter((r) => r.old.pass && !r.new.pass).map((r) => r.draftId);
  const improvements = ok.filter((r) => !r.old.pass && r.new.pass).map((r) => r.draftId);
  const newFactProblems = ok.filter((r) => r.old.factsOk && !r.new.factsOk).map((r) => r.draftId);
  const agreement = ok.length ? count((r) => r.old.pass === (r.decision !== "rejected")) / ok.length : null;
  const close = ok.map((r) => r.new.closeness).filter((x): x is number => x !== null);
  const errors = results.length - ok.length;

  const reasons: string[] = [];
  let verdict: EvalReport["verdict"] = "ready";
  if (ok.length < MIN_CASES) {
    verdict = "too_few_cases";
    reasons.push(`Only ${ok.length} decided replies to test on; need at least ${MIN_CASES}.`);
  } else {
    if (newPass < oldPass) reasons.push(`Fewer replies the owner would send: ${newPass} vs ${oldPass} before.`);
    if (regressions.length > Math.max(1, Math.floor(ok.length * 0.1))) reasons.push(`${regressions.length} replies that were fine before aren't now.`);
    if (newFactProblems.length) reasons.push(`${newFactProblems.length} new replies get facts wrong that the old ones got right.`);
    if (errors) reasons.push(`${errors} cases failed to run.`);
    if (agreement !== null && agreement < 0.7) reasons.push(`The grader agreed with the owner on only ${Math.round(agreement * 100)}% of old drafts: check the grader before trusting this.`);
    if (reasons.length) verdict = "not_ready";
  }
  return {
    tenantId, agent, candidateVersion: version, model: choice.provider === "anthropic" ? choice.model : `${choice.provider}/${choice.model}`,
    cases: ok.length, oldPass, newPass, graderAgreement: agreement === null ? null : Math.round(agreement * 100) / 100,
    regressions, improvements, newFactProblems, errors,
    avgCloseness: close.length ? Math.round((close.reduce((a, b) => a + b, 0) / close.length) * 100) / 100 : null,
    costUsd: cost === null ? null : Math.round(cost * 10000) / 10000, verdict, reasons, results,
  };
}

/** Plain-English summary for the terminal. Ids and numbers only. */
export function describe(r: EvalReport, name: string): string {
  const pct = (n: number) => (r.cases ? `${Math.round((n / r.cases) * 100)}%` : "-");
  const lines = [
    `${name}: ${r.agent} ${r.candidateVersion} on ${r.model}, ${r.cases} real enquiries`,
    `  Owner would send as is: before ${r.oldPass} (${pct(r.oldPass)}), new ${r.newPass} (${pct(r.newPass)})`,
    `  Closeness to what the owner sent: ${r.avgCloseness ?? "-"} (1 = same words)`,
    `  Grader agreed with the owner's real decisions: ${r.graderAgreement === null ? "-" : `${Math.round(r.graderAgreement * 100)}%`}`,
    r.regressions.length ? `  Worse than before: ${r.regressions.join(", ")}` : undefined,
    r.improvements.length ? `  Better than before: ${r.improvements.join(", ")}` : undefined,
    r.newFactProblems.length ? `  New fact problems: ${r.newFactProblems.join(", ")}` : undefined,
    r.costUsd !== null ? `  Cost of this test: $${r.costUsd}` : undefined,
    `  Verdict: ${r.verdict === "ready" ? "ready to publish" : r.verdict === "not_ready" ? "not ready" : "not enough decided replies yet"}`,
    ...r.reasons.map((x) => `    - ${x}`),
  ];
  return lines.filter(Boolean).join("\n");
}

/** Used by the CLI to load a published version from the database rather than the file. */
export async function publishedVersion(tenantId: string, agentKey: string, version: string): Promise<AgentDefinition> {
  const row = await withTenantSession(tenantId, (db) => one<{ definition: AgentDefinition }>(db,
    "select definition from agent_definitions where agent_key = $1 and version = $2", [agentKey, version]));
  if (!row) throw new Error(`${agentKey} ${version} isn't published. Use the file version, or run agents:sync first.`);
  return row.definition;
}
