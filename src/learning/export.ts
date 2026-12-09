// Training data for later: every reply draft a person judged, as one JSON line each. Ready for a fine-tuning or
// preference-tuning job (draft = what WorkBot wrote, sent = what the owner preferred) once there are thousands.
// Same masking as agents see: no contact details or identifiers. Never leaves the platform without a processor
// agreement that covers it and the business's say-so.
import { withTenantSession } from "../db.js";
import { audit } from "../audit.js";
import { editRatio } from "../authorship.js";
import { evalCases } from "./eval.js";

export interface TrainingRow {
  draftId: string;
  agentVersion: string | null;
  input: unknown;
  draft: string;
  sent: string | null;
  decision: "approved_unchanged" | "edited" | "rejected";
  rejectReason: string | null;
  editRatio: number | null;
}

export async function trainingRows(tenantId: string, opts: { limit?: number; actor?: string } = {}): Promise<TrainingRow[]> {
  return withTenantSession(tenantId, async (db) => {
    const rows = (await evalCases(db, opts.limit ?? 5000)).map((c) => ({
      draftId: c.draftId, agentVersion: c.agentVersion, input: c.input, draft: c.original, sent: c.sent ?? null,
      decision: c.decision, rejectReason: c.rejectReason ?? null,
      editRatio: c.sent ? editRatio(c.original, c.sent) : null,
    }));
    await audit(db, { tenantId, actor: opts.actor ?? "system", action: "learning.exported", detail: { rows: rows.length } });
    return rows;
  });
}

export const toJsonl = (rows: TrainingRow[]) => rows.map((r) => JSON.stringify(r)).join("\n") + (rows.length ? "\n" : "");
