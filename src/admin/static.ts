import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import { env } from "../env.js";

// Serves the built admin app (apps/admin, `npm run admin:build`) twice, as two panels:
// /admin is the HeyWorkBot team's panel, /app is the client panel for business owners and staff.
// The app picks the panel from its address; the API checks every request either way.
export const adminApp = new Hono();

adminApp.use("*", async (c, next) => {
  await next();
  const supabase = env.supabaseUrl ? ` ${new URL(env.supabaseUrl).origin}` : "";
  // The WhatsApp connect page sets its own policy: it alone may load Meta's signup script.
  if (c.req.path !== "/connect/whatsapp") c.header("Content-Security-Policy",
    `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'${supabase}; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`);
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "no-referrer");
  c.header("X-Frame-Options", "DENY");
  if (/^\/(admin|app)(\/|\/config\.json)?$/.test(c.req.path)) c.header("Cache-Control", "no-store");
});

// Public by design: the Supabase URL and anon key are meant to be in the browser. Row-level security and our own API checks do the protecting.
for (const base of ["/admin", "/app"]) {
  adminApp.get(`${base}/config.json`, (c) => c.json({ supabaseUrl: env.supabaseUrl ?? null, supabaseAnonKey: env.supabaseAnonKey ?? null }));
  adminApp.get(base, (c) => c.redirect(`${base}/`));
  // The build's own files are under /admin/assets/, so both panels load the same ones.
  adminApp.use(`${base}/*`, serveStatic({ root: "./apps/admin/dist", rewriteRequestPath: (p) => p.slice(base.length) || "/" }));
}
