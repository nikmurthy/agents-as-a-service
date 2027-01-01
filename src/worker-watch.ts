import { one, withAdmin } from "./db.js";
import { env } from "./env.js";
import { clients } from "./integrations/index.js";

// The worker writes and sends every reply, so a stopped worker is an outage that looks like silence (Dec 2026: it sat
// stopped for weeks). Two signals, both read from graphile-worker's own tables, so no schema change:
//  - the worker's cron runs every minute and records `last_execution` in graphile_worker._private_known_crontabs (the heartbeat);
//  - jobs that were due more than 10 minutes ago and that nothing has picked up. Jobs that have used up their tries stay
//    in the table for good and are never picked up again, so they don't count: they are failures, not a stopped worker.
// The server process checks this (the worker can't report its own death) and emails ALERT_EMAILS once per outage.

export const STALL_MINUTES = 10;

export type WorkerStatus = { state: "ok" | "stalled" | "unknown"; lastRunAt: string | null; overdueJobs: number };

export async function workerStatus(): Promise<WorkerStatus> {
  const timeout = new Promise<WorkerStatus>((r) => setTimeout(() => r({ state: "unknown", lastRunAt: null, overdueJobs: 0 }), 3000).unref());
  return Promise.race([query(), timeout]);
}

async function query(): Promise<WorkerStatus> {
  try {
    return await withAdmin(async (db) => {
      const hb = await one<{ last: Date | null }>(db, "select max(last_execution) as last from graphile_worker._private_known_crontabs");
      const jobs = await one<{ n: string }>(db,
        `select count(*) as n from graphile_worker.jobs
         where run_at < now() - make_interval(mins => $1) and attempts < max_attempts and (locked_at is null or locked_at < now() - make_interval(mins => $1))`, [STALL_MINUTES]);
      const overdueJobs = Number(jobs?.n ?? 0);
      const lastRunAt = hb?.last ? new Date(hb.last).toISOString() : null;
      return { state: overdueJobs > 0 ? "stalled" : "ok", lastRunAt, overdueJobs } as WorkerStatus;
    });
  } catch {
    return { state: "unknown", lastRunAt: null, overdueJobs: 0 };
  }
}

let alerted = false;

/** One check. Emails the admins when jobs are queued and nothing has run for 10 minutes; once per outage, and again when it recovers. */
export async function checkWorker(): Promise<WorkerStatus> {
  const s = await workerStatus();
  if (s.state === "stalled" && !alerted) {
    alerted = true;
    console.error(`Worker stalled: ${s.overdueJobs} job(s) waiting over ${STALL_MINUTES} minutes, last cron run ${s.lastRunAt ?? "never"}`);
    await notify("The HeyWorkBot worker has stopped",
      `${s.overdueJobs} job(s) have been waiting more than ${STALL_MINUTES} minutes and nothing has run. Replies are not being drafted or sent.\n\nCheck the worker machine in Fly and start it if it is stopped.`);
  } else if (s.state === "ok" && alerted) {
    alerted = false;
    await notify("The HeyWorkBot worker is running again", "Queued jobs are being picked up again.");
  }
  return s;
}

async function notify(subject: string, text: string) {
  const to = env.alertEmails;
  if (!to.length || !env.emailReady) return;
  for (const addr of to) {
    try { await clients.email.send({ to: addr, subject, text, html: `<p>${text.split("\n\n").join("</p><p>")}</p>` }); }
    catch (e: any) { console.warn("Couldn't email the worker alert:", String(e?.message ?? e).slice(0, 120)); }
  }
}

export function resetWorkerAlert() { alerted = false; }

/** Start the once-a-minute check inside the server process. */
export function startWorkerWatch() {
  setInterval(() => { checkWorker().catch((e) => console.warn("Worker check failed:", String(e?.message ?? e).slice(0, 120))); }, 60_000).unref();
}
