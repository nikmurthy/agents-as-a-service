import { parseArgs } from "node:util";
import { writeFileSync } from "node:fs";
import { closePool, many, withAdmin } from "../db.js";
import { tenantBySlug } from "../onboarding.js";
import { describe, evaluateTenant, publishedVersion } from "../learning/eval.js";
import { toJsonl, trainingRows } from "../learning/export.js";
import { PROVIDER_IDS, type ProviderId } from "../agents/providers/index.js";
import { releaseQueue } from "../jobs/queue.js";

const HELP = `
Learning from the owners' decisions.

Test a change to an agent on real enquiries before publishing it (edit config/agents/drafting.json first):
  npm run prod:learning -- test --slug marks-flooring --by "Charlotte"
  npm run prod:learning -- test --all --by "Charlotte"                   every active business
  options: --version 1.4.0          test a published version instead of the file
           --model claude-sonnet-5-5 [--provider anthropic]   try a different model
           --limit 20               how many recent decided replies (default 10, at least 5 needed)
           --out report.json        save the full report (ids and scores; add --show to include the new replies)

Export judged replies as training data (JSON lines, personal details masked):
  npm run prod:learning -- export --slug marks-flooring --out marks.jsonl --by "Charlotte"
`;

const [cmd, ...rest] = process.argv.slice(2);
const { values: a } = parseArgs({ args: rest, strict: false, options: {
  slug: { type: "string" }, all: { type: "boolean" }, agent: { type: "string" }, version: { type: "string" },
  model: { type: "string" }, provider: { type: "string" }, limit: { type: "string" }, out: { type: "string" },
  show: { type: "boolean" }, by: { type: "string" },
} }) as { values: Record<string, any> };

const actor = `admin:${a.by ?? "unknown"}`;
let failed = false;
try {
  if (cmd === "test" && (a.slug || a.all)) {
    const agent = a.agent ?? "drafting";
    const businesses = a.all
      ? await withAdmin((db) => many<{ id: string; name: string }>(db, "select id, name from tenants where status = 'active' order by name"))
      : [await tenantBySlug(a.slug)];
    if (a.provider && !PROVIDER_IDS.includes(a.provider)) throw new Error(`Unknown provider ${a.provider}`);
    const choice = a.model ? { provider: (a.provider ?? "anthropic") as ProviderId, model: a.model } : undefined;
    const reports = [];
    for (const b of businesses) {
      const candidate = a.version ? await publishedVersion(b.id, agent, a.version) : undefined;
      console.log(`Testing ${b.name}...`);
      const r = await evaluateTenant(b.id, agent, { candidate, choice, limit: a.limit ? Number(a.limit) : undefined, showText: !!a.show, actor, log: (l) => process.stdout.write(`\r${l}`) });
      console.log(`\r\x1b[K${describe(r, b.name)}\n`);
      reports.push({ business: b.name, ...r });
      if (r.verdict === "not_ready") failed = true;
    }
    if (a.out) { writeFileSync(a.out, JSON.stringify(reports, null, 2)); console.log(`Full report written to ${a.out}`); }
  } else if (cmd === "export" && a.slug && a.out) {
    const t = await tenantBySlug(a.slug);
    const rows = await trainingRows(t.id, { actor });
    writeFileSync(a.out, toJsonl(rows));
    console.log(`${rows.length} judged replies written to ${a.out}`);
  } else console.log(HELP);
} finally {
  await releaseQueue();
  await closePool();
}
if (failed) process.exitCode = 1;
