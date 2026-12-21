// One place that lists every use case a business can switch on. A new use case is one entry here (plus its migration,
// workflow and tests, per CLAUDE.md); test/use-cases.test.ts fails if a place was missed.

export interface UseCaseEntry {
  id: string;
  /** Plain-English name, as the owner would say it. */
  label: string;
  /** The scheduled task that does its work, if it has one (a key of taskList in jobs/tasks.ts). */
  task?: string;
  /** When that task runs (crontab syntax, UTC). */
  cron?: string;
}

export const USE_CASE_REGISTRY = [
  { id: "answer_enquiries", label: "Answer enquiries" },
  { id: "book_appointments", label: "Book appointments" },
  { id: "chase_quotes", label: "Chase quotes that have gone quiet", task: "chase_quotes", cron: "0 9 * * *" },
  { id: "ask_feedback", label: "Ask customers how it went", task: "ask_feedback", cron: "0 10 * * *" },
] as const satisfies readonly UseCaseEntry[];

type Ids = (typeof USE_CASE_REGISTRY)[number]["id"];
/** The ids, in registry order, as a const tuple so zod enums keep working. */
export const USE_CASE_IDS = USE_CASE_REGISTRY.map((u) => u.id) as unknown as readonly [Ids, ...Ids[]];

/** The crontab line for a use case's scheduled task (throws if it has none, so a typo cannot silently drop a job). */
export function useCaseCronLine(id: Ids): string {
  const u = USE_CASE_REGISTRY.find((x) => x.id === id) as UseCaseEntry | undefined;
  if (!u?.task || !u.cron) throw new Error(`Use case ${id} has no scheduled task`);
  return `${u.cron} ${u.task}`;
}
