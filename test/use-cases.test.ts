// The use-case registry is the one list of use cases. These checks fail if a place was missed when one is added.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";

const { getPool, closePool } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { USE_CASE_REGISTRY } = await import("../src/use-cases.js");
const { USE_CASES } = await import("../src/settings-schema.js");
const { taskList, crontab, PLATFORM_CRON } = await import("../src/jobs/tasks.js");

before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
});
after(closePool);

test("every registry id is allowed by the tenant_use_cases check constraint", async () => {
  const r = await getPool().query("select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'tenant_use_cases_use_case_check'");
  assert.equal(r.rowCount, 1);
  for (const u of USE_CASE_REGISTRY) assert.ok(r.rows[0].def.includes(`'${u.id}'`), `${u.id} is missing from the check constraint: it needs a migration`);
});

test("every registry task exists in taskList, and the settings enum follows the registry", () => {
  for (const u of USE_CASE_REGISTRY) {
    if ("task" in u) assert.ok(u.task in taskList, `${u.id} names task "${u.task}", which is not in taskList`);
    assert.equal("task" in u, "cron" in u, `${u.id} needs both a task and a cron, or neither`);
  }
  assert.deepEqual([...USE_CASES], USE_CASE_REGISTRY.map((u) => u.id));
});

test("every scheduled task is either a registry task or a listed platform job, and every registry cron is scheduled", () => {
  const lines = crontab.split("\n").map((l) => l.trim().split(/\s+/));
  const scheduled = lines.map((f) => f.slice(5).join(" "));
  const known = new Set<string>([...PLATFORM_CRON, ...USE_CASE_REGISTRY.flatMap((u) => ("task" in u ? [u.task] : []))]);
  for (const t of scheduled) assert.ok(known.has(t), `crontab runs "${t}" but it is in neither the use-case registry nor PLATFORM_CRON`);
  for (const u of USE_CASE_REGISTRY) {
    if (!("task" in u)) continue;
    const line = lines.find((f) => f.slice(5).join(" ") === u.task);
    assert.ok(line, `${u.id}'s task is not in the crontab`);
    assert.equal(line!.slice(0, 5).join(" "), u.cron);
  }
});
