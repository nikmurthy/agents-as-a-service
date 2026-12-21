import { serve } from "@hono/node-server";
import { app } from "./app.js";
import { env } from "./env.js";
import { startWorkerWatch } from "./worker-watch.js";

serve({ fetch: app.fetch, port: env.port }, (info) => console.log(`Webhook server on :${info.port}`));
startWorkerWatch();
