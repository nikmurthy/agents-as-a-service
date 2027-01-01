import { Hono } from "hono";
import { env } from "./env.js";
import { one, withAdmin, withTenant } from "./db.js";
import { encryptJson, randomToken, sign, verify, verifyMetaSignature } from "./crypto.js";
import { clients } from "./integrations/index.js";
import { dmToInbound, parseDmWebhook } from "./channels/parse.js";
import { decryptJson } from "./crypto.js";
import { parseCheckatradeWebhook, parseSmsRelay, parseWebForm, parseWhatsAppContactSync, parseWhatsAppEchoes, parseWhatsAppFailures, parseWhatsAppWebhook, waToInbound } from "./channels/parse.js";
import { businessForNumber, deliveryFailed, finishWhatsAppSignup, isForTheBusiness, ownerReplied, saveContacts } from "./whatsapp-business.js";
import { ingest } from "./ingest.js";
import { audit } from "./audit.js";
import { googleConnectLink, googleRedirectUri, microsoftRedirectUri } from "./google-link.js";
import { connectJobber, jobberRedirectUri } from "./lead-push.js";
import { connectGoogleBusiness, googleBusinessRedirectUri } from "./google-business.js";
import { accountingRedirectUri, connectAccounting, isAccountingKind } from "./accounting.js";
import { ACCOUNTING_NAMES } from "./integrations/accounting.js";
import { whatsappConnectLink, safeReturn } from "./whatsapp-link.js";
import { admin } from "./admin/routes.js";
import { adminApp } from "./admin/static.js";
import { workerStatus } from "./worker-watch.js";
import { joinWaitlist, tooMany, unsubscribe, webSite } from "./web.js";
import { draftReply, overDailyLimit, tryTooMany } from "./try-draft.js";
import { addCorrection, listCorrections, pageByToken, claimProspectPage } from "./prospect-pages.js";
import { prospectChat, chatTooMany } from "./prospect-chat.js";
import { claimedPage, claimFormPage, endedPage, prospectPageHtml } from "./prospect-page-html.js";
import { prospectViewTooMany } from "./prospect-view-limit.js";

export const app = new Hono();

// ok stays true when the worker is stalled (a failing check would only restart the server); the alert email is the signal.
app.get("/health", async (c) => c.json({ ok: true, worker: await workerStatus() }));

// Admin web app API (Supabase sign-in). See src/admin/.
app.route("/api", admin);
// A prospect's private pre-built page (HWB-040). The token in the link is the only access; unknown, expired and claimed
// links all get the same "ended" page. Never indexed, never sends a referrer. Rate limited per address.
app.get("/p/:token", async (c) => {
  const headers = { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer", "cache-control": "private, no-store" };
  const ip = c.req.header("fly-client-ip") ?? (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim();
  if (prospectViewTooMany(ip || "unknown")) return c.text("Too many requests. Try again in a while.", 429, { "retry-after": "3600" });
  const page = await pageByToken(c.req.param("token"));
  return c.body(page ? prospectPageHtml(page, await listCorrections(page.id)) : endedPage(), 200, headers);
});
// "This is wrong" on a fact (HWB-015). Same private token, rate limit and human check as the page; bad links get the same "ended" answer.
app.post("/p/:token/corrections", async (c) => {
  const ip = c.req.header("fly-client-ip") ?? (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim();
  if (prospectViewTooMany(ip || "unknown", Date.now(), 20)) return c.json({ ok: false, reason: "busy" }, 429);
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") return c.json({ ok: false, reason: "invalid" }, 400);
  if (env.humanCheckReady) {
    const t = typeof (body as any).human === "string" ? (body as any).human : "";
    const human = t ? await clients.humanCheck.verify(t, ip || undefined).catch(() => false) : false;
    if (!human) return c.json({ ok: false, reason: "human" }, 400);
  }
  const r = await addCorrection(c.req.param("token"), String((body as any).fact ?? ""), (body as any).note);
  if (r === "ended") return c.json({ ok: false, reason: "ended" }, 404);
  if (r === "too_many") return c.json({ ok: false, reason: "limit" }, 429);
  if (r === "invalid") return c.json({ ok: false, reason: "invalid" }, 400);
  return c.json({ ok: true });
});
// The 10-message test chat on a prospect's page (HWB-041). No email address, nothing stored or logged. See src/prospect-chat.ts.
app.post("/p/:token/chat", async (c) => {
  const headers = { "x-robots-tag": "noindex, nofollow", "cache-control": "private, no-store" };
  const ip = c.req.header("fly-client-ip") ?? (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim();
  if (chatTooMany(ip || "unknown")) return c.json({ ok: false, reason: "busy" }, 429, headers);
  const page = await pageByToken(c.req.param("token"));
  if (!page) return c.json({ ok: false, reason: "ended" }, 404, headers);
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") return c.json({ ok: false, reason: "invalid" }, 400, headers);
  // Same human check as the corrections box, when it is on. The widget is reset after every message, so each one carries a fresh token.
  if (env.humanCheckReady) {
    const t = typeof (body as any).human === "string" ? (body as any).human : "";
    const human = t ? await clients.humanCheck.verify(t, ip || undefined).catch(() => false) : false;
    if (!human) return c.json({ ok: false, reason: "human" }, 400, headers);
  }
  const r = await prospectChat(page, (body as any).message);
  if (r.kind === "invalid") return c.json({ ok: false, reason: "invalid" }, 400, headers);
  if (r.kind === "limit") return c.json({ ok: false, reason: "limit", message: "That's the 10 messages for this page. To keep going, press Make this mine and we'll set you up." }, 429, headers);
  if (r.kind === "busy") return c.json({ ok: false, reason: "busy" }, 429, headers);
  if (r.kind === "error") return c.json({ ok: false, reason: "error" }, 502, headers);
  return c.json({ ok: true, ...r }, 200, headers);
});
// "Make this mine" (HWB-042): name and email only. Same per-address sign-up limit as the waitlist; the hidden field is for bots.
app.post("/p/:token/claim", async (c) => {
  const headers = { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer", "cache-control": "private, no-store" };
  const ip = c.req.header("fly-client-ip") ?? (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim();
  if (tooMany(ip || "unknown")) return c.text("Too many requests. Try again in a while.", 429, { "retry-after": "60" });
  const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  if (str(form.company)) return c.body(endedPage(), 200, headers); // the hidden field only bots fill in
  const token = c.req.param("token");
  const r = await claimProspectPage(token, { name: str(form.name), email: str(form.email) });
  if (r.kind === "claimed") return c.body(claimedPage(), 200, headers);
  if (r.kind === "invalid") {
    const page = await pageByToken(token);
    return c.body(page ? claimFormPage(page, "Please check your name and email address.") : endedPage(), 400, headers);
  }
  return c.body(endedPage().replace("This link has ended.", "Already set up, or this link has ended."), 200, headers);
});
// The HeyWorkBot website at the root (heyworkbot.com). Before adminApp, so the site keeps its own headers.
app.route("/", webSite("./apps/web/out"));
app.post("/waitlist", async (c) => {
  const ip = c.req.header("fly-client-ip") ?? (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim();
  if (tooMany(ip || "unknown")) return c.json({ ok: false, reason: "busy" }, 429);
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") return c.json({ ok: false, reason: "invalid" }, 400);
  if ((body as any).company) return c.json({ ok: true }); // the hidden field only bots fill in
  const r = await joinWaitlist(body as Record<string, unknown>, ip || undefined);
  if (r === "invalid") return c.json({ ok: false, reason: "invalid" }, 400);
  if (r === "not_human") return c.json({ ok: false, reason: "human" }, 400);
  return c.json({ ok: true });
});
// The website's try-it page: paste an enquiry, get a draft reply. No sign-up; nothing is stored or logged. See src/try-draft.ts.
app.post("/try/draft", async (c) => {
  const ip = c.req.header("fly-client-ip") ?? (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim();
  if (tryTooMany(ip || "unknown")) return c.json({ ok: false, reason: "busy" }, 429);
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== "object") return c.json({ ok: false, reason: "invalid" }, 400);
  if ((body as any).company) return c.json({ ok: true, kind: "needs_you", reason: "" }); // the hidden field only bots fill in
  if (env.humanCheckReady) {
    const token = typeof (body as any).human === "string" ? (body as any).human : "";
    const human = token ? await clients.humanCheck.verify(token, ip || undefined).catch(() => false) : false;
    if (!human) return c.json({ ok: false, reason: "human" }, 400);
  }
  if (overDailyLimit()) return c.json({ ok: false, reason: "busy" }, 429);
  const r = await draftReply({ enquiry: (body as any).enquiry, trade: (body as any).trade });
  if (r.kind === "invalid") return c.json({ ok: false, reason: "invalid" }, 400);
  if (r.kind === "error") return c.json({ ok: false, reason: "error" }, 502);
  return c.json({ ok: true, ...r });
});
// The unsubscribe link in welcome emails. Opening it only shows the choices, so link checkers in mail apps can't
// unsubscribe anyone by visiting it. Mail apps' own one-click unsubscribe (RFC 8058) posts here directly and only
// stops the emails; taking someone off the free-trial list is always their own choice on the page.
const unsubPage = (msg: string, token?: string) => {
  const button = (what: string, label: string, primary: boolean) =>
    `<button name="what" value="${what}" style="display:block;width:100%;min-height:48px;margin:0 0 12px;padding:10px 20px;border-radius:10px;font:600 16px Inter,system-ui,sans-serif;cursor:pointer;${primary ? "border:0;background:#1F7A5C;color:#fff" : "border:1px solid #D5DBD7;background:#fff;color:#0F2A24"}">${label}</button>`;
  const form = token ? `<form method="post" style="margin-top:1.5rem"><input type="hidden" name="t" value="${token.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">
${button("emails", "Unsubscribe from emails", true)}
<p style="margin:0 0 1.25rem;font-size:14px;color:#5A6662">You stay signed up for your free trial, so we can still set you up if you get in touch.</p>
${button("list", "Unsubscribe and take me off the free-trial list", false)}
<p style="margin:0;font-size:14px;color:#5A6662">We delete your sign-up. You can sign up again on heyworkbot.com any time.</p></form>` : "";
  return `<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Unsubscribe · HeyWorkBot</title>
<body style="margin:0;background:#F4F6F3;font-family:Inter,system-ui,sans-serif;color:#3E4C48"><main style="max-width:32rem;margin:4rem auto;padding:0 1.25rem;line-height:1.55">
<p style="font-size:22px;font-weight:700;letter-spacing:-0.03em;margin:0 0 1.5rem"><span style="color:#0F2A24">HeyWork</span><span style="color:#1F7A5C">Bot</span></p>
<p style="font-size:17px;margin:0">${msg}</p>${form}
</main></body></html>`;
};
app.get("/waitlist/unsubscribe", (c) => {
  c.header("Referrer-Policy", "no-referrer");
  return c.html(unsubPage("What would you like to do?", c.req.query("t") ?? ""));
});
app.post("/waitlist/unsubscribe", async (c) => {
  const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const t = c.req.query("t") ?? (typeof form.t === "string" ? form.t : "");
  const what = form.what === "list" ? "list" : "emails";
  const ok = await unsubscribe(t, what);
  c.header("Referrer-Policy", "no-referrer");
  if (!ok) return c.html(unsubPage("That link doesn't look right. Reply to any of our emails and we'll take you off by hand."), 400);
  return c.html(unsubPage(what === "list"
    ? "Done. You won't get any more emails from us, and you're off the free-trial list."
    : "Done. You won't get any more emails from us. You're still signed up for your free trial."));
});
app.route("/", adminApp);

// ---------------------------------------------------------------- WhatsApp (customers and owners)
// ---------------------------------------------------------------- Facebook Messenger and Instagram DMs (same Meta app)
app.get("/webhooks/meta", (c) => {
  const q = c.req.query();
  if (q["hub.mode"] === "subscribe" && q["hub.verify_token"] === env.waVerifyToken) return c.text(q["hub.challenge"] ?? "");
  return c.text("Forbidden", 403);
});

app.post("/webhooks/meta", async (c) => {
  const raw = await c.req.text();
  if (!env.waAppSecrets.some((secret) => verifyMetaSignature(raw, c.req.header("x-hub-signature-256"), secret))) return c.text("Invalid signature", 401);
  for (const d of parseDmWebhook(JSON.parse(raw))) {
    const conn = await withAdmin((db) => one<{ tenant_id: string; location_id: string | null; external_id: string; config: any; secret_ciphertext: string }>(db,
      "select tenant_id, location_id, external_id, config, secret_ciphertext from channel_connections where kind = $1 and external_id = $2 and status = 'active'",
      [d.kind === "facebook" ? "facebook_page" : "instagram", d.accountId]));
    if (!conn) continue;  // not a Page or account any business has connected
    const { pageToken } = decryptJson<{ pageToken: string }>(conn.secret_ciphertext);
    const pageId = d.kind === "facebook" ? conn.external_id : String(conn.config.pageId);
    const name = await clients.metaDm.profileName({ pageId, pageToken }, d.kind, d.senderId);
    await ingest(conn.tenant_id, dmToInbound(d, name), conn.location_id);
  }
  return c.text("OK");
});

app.get("/webhooks/whatsapp", (c) => {
  const q = c.req.query();
  if (q["hub.mode"] === "subscribe" && q["hub.verify_token"] === env.waVerifyToken) return c.text(q["hub.challenge"] ?? "");
  return c.text("Forbidden", 403);
});

app.post("/webhooks/whatsapp", async (c) => {
  const raw = await c.req.text();
  const sig = c.req.header("x-hub-signature-256");
  if (!env.waAppSecrets.some((secret) => verifyMetaSignature(raw, sig, secret))) {
    // Usually WA_APP_SECRET is from a different Meta app than the one sending. Never log the body or the secret.
    console.warn("WhatsApp webhook refused: signature doesn't match WA_APP_SECRET or PLATFORM_WA_APP_SECRET", sig ? "" : "(no signature)");
    return c.text("Invalid signature", 401);
  }
  const body = JSON.parse(raw);
  for (const w of parseWhatsAppWebhook(body)) {
    const n = await businessForNumber(w.phoneNumberId);
    // The Phone number ID isn't connected to any business (often the account ID was pasted instead). Not personal data.
    if (!n) console.warn("WhatsApp message for a number no business has connected: Phone number ID", w.phoneNumberId);
    // A customer messaging a business. On a sole trader's one shared number, personal chats are left alone.
    if (n && (await isForTheBusiness(n, w.from))) await ingest(n.tenantId, waToInbound(w), n.locationId);
  }
  // The owner answered someone themselves in the WhatsApp Business app.
  for (const e of parseWhatsAppEchoes(body)) {
    const n = await businessForNumber(e.phoneNumberId);
    if (n) await ownerReplied(n.tenantId, e);
  }
  // A reply Meta accepted but couldn't deliver.
  for (const f of parseWhatsAppFailures(body)) {
    const n = await businessForNumber(f.phoneNumberId);
    if (n) await deliveryFailed(n.tenantId, f);
  }
  // The contacts saved in the owner's WhatsApp Business app (kept only as hashes).
  const synced = parseWhatsAppContactSync(body);
  for (const id of new Set(synced.map((s) => s.phoneNumberId))) {
    const n = await businessForNumber(id);
    if (n) await saveContacts(n.tenantId, synced.filter((s) => s.phoneNumberId === id));
  }
  return c.text("ok");
});

// ---------------------------------------------------------------- Website forms
app.post("/webhooks/forms/:token", async (c) => {
  const conn = await withAdmin((db) => one<{ tenant_id: string; location_id: string | null }>(db,
    "select tenant_id, location_id from channel_connections where kind = 'web_form' and external_id = $1 and status = 'active'", [c.req.param("token")]));
  if (!conn) return c.text("Not found", 404);
  const type = c.req.header("content-type") ?? "";
  const body = type.includes("application/json") ? await c.req.json() : Object.fromEntries(Object.entries(await c.req.parseBody()).map(([k, v]) => [k, String(v)]));
  await ingest(conn.tenant_id, parseWebForm(body), conn.location_id);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- Text messages from a Mac (tools/mac-sms-relay)
// The relay posts { messages: [{ id, from, name?, text, receivedAt }] }. The token in the URL is the secret.
app.post("/webhooks/sms/:token", async (c) => {
  const conn = await withAdmin((db) => one<{ tenant_id: string; location_id: string | null }>(db,
    "select tenant_id, location_id from channel_connections where kind = 'sms_relay' and external_id = $1 and status = 'active'", [c.req.param("token")]));
  if (!conn) return c.text("Not found", 404);
  const body = await c.req.json().catch(() => null);
  const list: any[] = Array.isArray(body?.messages) ? body.messages.slice(0, 100) : body ? [body] : [];
  let accepted = 0;
  for (const raw of list) {
    let msg;
    try { msg = parseSmsRelay(raw); } catch { continue; }
    await ingest(conn.tenant_id, msg, conn.location_id); accepted++;
  }
  return c.json({ ok: true, accepted });
});

// ---------------------------------------------------------------- Checkatrade lead webhook (strategic accounts)
app.post("/webhooks/checkatrade/:token", async (c) => {
  const allowed = env.checkatradeAllowedIps;
  const ip = (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim();
  if (allowed.length && !allowed.includes(ip)) return c.text("Forbidden", 403);
  const conn = await withAdmin((db) => one<{ tenant_id: string; location_id: string | null }>(db,
    "select tenant_id, location_id from channel_connections where kind = 'checkatrade_webhook' and external_id = $1 and status = 'active'", [c.req.param("token")]));
  if (!conn) return c.text("Not found", 404);
  await ingest(conn.tenant_id, parseCheckatradeWebhook(await c.req.json()), conn.location_id);
  return c.text("Created", 201);
});

// ---------------------------------------------------------------- Google connection (Gmail + Calendar)
export { googleConnectLink };
const redirectUri = googleRedirectUri;

app.get("/connect/google", (c) => {
  const s = c.req.query("s") ?? "";
  if (!verify<{ t: string; exp?: number }>(s)) return c.html(page("This link has expired. Ask for a new one."), 400);
  return c.redirect(clients.google.authUrl(s, redirectUri()));
});

app.get("/oauth/google/callback", async (c) => {
  const state = verify<{ t: string; exp?: number }>(c.req.query("state") ?? "");
  const code = c.req.query("code");
  if (!state || !code) return c.html(page("Something went wrong connecting Google. Please try the link again."), 400);
  const tokens = await clients.google.exchangeCode(code, redirectUri());
  const profile = await clients.google.gmailProfile(tokens.access_token);
  const grant = profile.emailAddress;
  await withTenant(state.t, async (db) => {
    const secret = encryptJson(tokens);
    for (const [kind, cursor] of [["gmail", { historyId: profile.historyId }], ["google_calendar", {}]] as const) {
      await db.query(
        `insert into channel_connections (tenant_id, kind, external_id, label, secret_ciphertext, config, cursor)
         values (app_current_tenant(), $1, $2, $2, $3, $4, $5)
         on conflict (kind, external_id) do update set secret_ciphertext = excluded.secret_ciphertext, status = 'active', last_error = null, config = excluded.config`,
        [kind, profile.emailAddress, secret, { grant }, cursor]);
    }
    await audit(db, { tenantId: state.t, actor: "owner", action: "google.connected", detail: { account: profile.emailAddress } });
  });
  return c.html(page(`Connected ✓<br>Gmail and Google Calendar for ${profile.emailAddress} are now linked. You can close this page.`));
});

// ---------------------------------------------------------------- Microsoft 365 / Outlook (mail + calendar)
app.get("/connect/microsoft", (c) => {
  const s = c.req.query("s") ?? "";
  if (!verify<{ t: string; exp?: number }>(s)) return c.html(page("This link has expired. Ask for a new one."), 400);
  if (!env.microsoftReady) return c.html(page("Connecting Outlook isn't switched on yet."), 503);
  return c.redirect(clients.microsoft.authUrl(s, microsoftRedirectUri()));
});

app.get("/oauth/microsoft/callback", async (c) => {
  const state = verify<{ t: string; exp?: number }>(c.req.query("state") ?? "");
  const code = c.req.query("code");
  if (!state || !code) return c.html(page("Something went wrong connecting Outlook. Please try the link again."), 400);
  try {
    const tokens = await clients.microsoft.exchangeCode(code, microsoftRedirectUri());
    const { email } = await clients.microsoft.me(tokens.access_token);
    const first = await clients.microsoft.inboxDelta(tokens.access_token);   // start reading mail from now
    await withTenant(state.t, async (db) => {
      const secret = encryptJson(tokens);
      for (const [kind, cursor] of [["outlook", { deltaLink: first.deltaLink }], ["outlook_calendar", {}]] as const) {
        await db.query(
          `insert into channel_connections (tenant_id, kind, external_id, label, secret_ciphertext, config, cursor)
           values (app_current_tenant(), $1, $2, $2, $3, $4, $5)
           on conflict (kind, external_id) do update set secret_ciphertext = excluded.secret_ciphertext, status = 'active', last_error = null, config = excluded.config, cursor = excluded.cursor`,
          [kind, email, secret, { grant: email }, cursor]);
      }
      await audit(db, { tenantId: state.t, actor: "owner", action: "outlook.connected" });
    });
    return c.html(page(`Connected ✓<br>Outlook mail and calendar for ${escapeHtml(email)} are now linked. You can close this page.`));
  } catch (e: any) {
    console.error("outlook connect failed", state.t, String(e?.message ?? e).slice(0, 200));
    return c.html(page("Outlook didn't let us connect. Please try the link again."), 400);
  }
});

// ---------------------------------------------------------------- Jobber (new enquiries become Jobber requests)
app.get("/connect/jobber", (c) => {
  const s = c.req.query("s") ?? "";
  if (!verify<{ t: string; exp?: number }>(s)) return c.html(page("This link has expired. Ask for a new one."), 400);
  if (!env.jobberReady) return c.html(page("Connecting Jobber isn't switched on yet."), 503);
  // A link made by a platform admin works for a hidden integration (to try it out), so this checks only the signature.
  return c.redirect(clients.jobber.authUrl(s, jobberRedirectUri()));
});

app.get("/oauth/jobber/callback", async (c) => {
  const state = verify<{ t: string; exp?: number }>(c.req.query("state") ?? "");
  const code = c.req.query("code");
  if (!state || !code) return c.html(page("Something went wrong connecting Jobber. Please try the link again."), 400);
  try {
    const tokens = await clients.jobber.exchangeCode(code, jobberRedirectUri());
    const name = await connectJobber(state.t, tokens, "owner");
    return c.html(page(`Connected ✓<br>New enquiries will now appear in Jobber for ${escapeHtml(name)}. You can close this page.`));
  } catch (e: any) {
    console.error("jobber connect failed", state.t, String(e?.message ?? e).slice(0, 200));
    return c.html(page("Jobber didn't let us connect. Please try the link again."), 400);
  }
});

// ---------------------------------------------------------------- Google Business Profile (reviews)
app.get("/connect/google-business", (c) => {
  const s = c.req.query("s") ?? "";
  if (!verify<{ t: string; exp?: number }>(s)) return c.html(page("This link has expired. Ask for a new one."), 400);
  if (!env.googleBusinessReady) return c.html(page("Connecting Google Business Profile isn't switched on yet."), 503);
  return c.redirect(clients.googleBusiness.authUrl(s, googleBusinessRedirectUri()));
});

app.get("/oauth/google-business/callback", async (c) => {
  const state = verify<{ t: string; exp?: number }>(c.req.query("state") ?? "");
  const code = c.req.query("code");
  if (!state || !code) return c.html(page("Something went wrong connecting Google Business Profile. Please try the link again."), 400);
  try {
    const tokens = await clients.googleBusiness.exchangeCode(code, googleBusinessRedirectUri());
    const r = await connectGoogleBusiness(state.t, tokens, "owner");
    return c.html(page(`Connected ✓<br>Your marketing assistant can now see new Google reviews for ${escapeHtml(r.title)} and suggest replies. Nothing is posted without your OK unless you choose otherwise.${r.others ? ` (You have ${r.others + 1} locations; we've connected the first. Ask us if you need another.)` : ""} You can close this page.`));
  } catch (e: any) {
    console.error("google business connect failed", state.t, String(e?.message ?? e).slice(0, 200));
    return c.html(page(/No Business Profile/.test(String(e?.message)) ? "We couldn't find a Business Profile on that Google account. Try signing in with the account that manages it." : "Google didn't let us connect. Please try the link again."), 400);
  }
});

// ---------------------------------------------------------------- Accounting: Xero, FreeAgent, QuickBooks (read-only)
app.get("/connect/:kind{xero|freeagent|quickbooks}", (c) => {
  const kind = c.req.param("kind");
  if (!isAccountingKind(kind)) return c.html(page("Not found."), 404);
  const s = c.req.query("s") ?? "";
  if (!verify<{ t: string; exp?: number }>(s)) return c.html(page("This link has expired. Ask for a new one."), 400);
  if (!env.accountingReady(kind)) return c.html(page(`Connecting ${ACCOUNTING_NAMES[kind]} isn't switched on yet.`), 503);
  return c.redirect(clients.accounting[kind].authUrl(s, accountingRedirectUri(kind)));
});

app.get("/oauth/:kind{xero|freeagent|quickbooks}/callback", async (c) => {
  const kind = c.req.param("kind");
  if (!isAccountingKind(kind)) return c.html(page("Not found."), 404);
  const state = verify<{ t: string; exp?: number }>(c.req.query("state") ?? "");
  const code = c.req.query("code");
  if (!state || !code) return c.html(page(`Something went wrong connecting ${ACCOUNTING_NAMES[kind]}. Please try the link again.`), 400);
  try {
    const tokens = await clients.accounting[kind].exchangeCode(code, accountingRedirectUri(kind), { realmId: c.req.query("realmId") });
    const name = await connectAccounting(state.t, kind, tokens, "owner");
    return c.html(page(`Connected ✓<br>Your bookkeeper can now see overdue invoices in ${escapeHtml(ACCOUNTING_NAMES[kind])} for ${escapeHtml(name)}. Nothing is changed in your accounts. You can close this page.`));
  } catch (e: any) {
    console.error(`${kind} connect failed`, state.t, String(e?.message ?? e).slice(0, 200));
    return c.html(page(`${ACCOUNTING_NAMES[kind]} didn't let us connect. Please try the link again.`), 400);
  }
});

// ---------------------------------------------------------------- WhatsApp Business app number (Meta Embedded Signup)
// The owner opens a signed link, signs in to Facebook in Meta's own popup and picks the number they use in the
// WhatsApp Business app. We never see their Facebook password. This page alone loads Meta's script.
export { whatsappConnectLink };

app.get("/connect/whatsapp", (c) => {
  const s = c.req.query("s") ?? "";
  const state = verify<{ t: string; exp?: number; r?: string }>(s);
  if (!state) return c.html(page("This link has expired. Ask for a new one."), 400);
  if (!env.metaAppId || !env.metaSignupConfigId) return c.html(page("Connecting a WhatsApp Business app number isn't switched on yet. It's waiting for Meta's approval."), 503);
  const nonce = randomToken(12);
  c.header("Content-Security-Policy", [
    "default-src 'self'", `script-src 'nonce-${nonce}' https://connect.facebook.net`, "frame-src https://*.facebook.com",
    "connect-src 'self' https://*.facebook.com", "img-src 'self' data: https:", "style-src 'unsafe-inline'",
    "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'",
  ].join("; "));
  return c.html(whatsappSignupPage(nonce, s, safeReturn(state.r)));
});

app.post("/connect/whatsapp/finish", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const state = verify<{ t: string; exp?: number; r?: string }>(String(b.s ?? ""));
  const ok = (v: unknown) => typeof v === "string" && /^[\w-]{1,512}$/.test(v);
  if (!state || !ok(b.code) || (b.wabaId != null && !ok(b.wabaId)) || (b.phoneNumberId != null && !ok(b.phoneNumberId))) return c.json({ message: "Something went wrong. Please try the link again." }, 400);
  try {
    const r = await finishWhatsAppSignup(state.t, { code: b.code, wabaId: b.wabaId ?? undefined, phoneNumberId: b.phoneNumberId ?? undefined }, "owner");
    return c.json({ ok: true, ...r });
  } catch (e: any) {
    console.error("whatsapp signup failed", state.t, e?.message);
    return c.json({ message: /already|duplicate|row-level/.test(String(e?.message)) ? "That number is already connected to another business." : "Meta didn't accept the connection. Please try again." }, 502);
  }
});

const whatsappSignupPage = (nonce: string, s: string, returnTo?: string) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Connect your WhatsApp</title>
<style>
  body{font-family:Inter,system-ui,sans-serif;max-width:32rem;margin:2.5rem auto;padding:0 1rem;line-height:1.6;font-size:18px;color:#3E4C48;background:#F4F6F3}
  .brand{font-weight:700;letter-spacing:-0.03em;font-size:1.3rem;color:#0F2A24}.brand span{color:#1F7A5C}
  h1{font-size:1.5rem;color:#0F2A24;margin:1.2rem 0 .5rem}
  .card{background:#fff;border:1px solid #E1E6E2;border-radius:12px;padding:1.25rem 1.5rem;margin:1rem 0}
  button.go{font-family:inherit;font-size:1.1rem;font-weight:600;min-height:48px;padding:0 1.5rem;border-radius:8px;border:0;background:#1F7A5C;color:#fff;cursor:pointer}
  #status{text-align:center;padding:1.5rem 1rem}#status[hidden]{display:none}
  #status .title{font-size:1.25rem;font-weight:600;color:#0F2A24;margin:.6rem 0 .2rem}#status .detail{margin:0;color:#5A6662}
  .icon{height:48px;display:flex;justify-content:center;align-items:center}
  .hg,.tick,.cross{display:none}
  #status.wait .hg{display:block;animation:flip 2.4s ease-in-out infinite}
  #status.ok .tick,#status.bad .cross{display:flex;width:44px;height:44px;border-radius:50%;align-items:center;justify-content:center;font-weight:700;font-size:1.4rem;color:#fff}
  #status.ok .tick{background:#1F7A5C}#status.bad .cross{background:#B3412E}
  @keyframes flip{0%,35%{transform:rotate(0)}65%,100%{transform:rotate(180deg)}}
  @media (prefers-reduced-motion:reduce){#status.wait .hg{animation:none}}
  #back{display:inline-block;margin-top:.8rem;color:#1F7A5C;font-weight:600}#back[hidden]{display:none}
  .small{font-size:.9rem;color:#5A6662}
</style>
<body>
<div class="brand">HeyWork<span>Bot</span></div>
<h1>Connect your WhatsApp</h1>
<div id="intro">
<p>You'll sign in to Facebook in Meta's own window, then choose the number you want HeyWorkBot to answer from. Use the number you already have in the WhatsApp Business app, or add a new one. We never see your Facebook password.</p>
<ul><li>If you use the WhatsApp Business app, keep it on your phone and carry on using it exactly as now.</li><li>Your personal chats stay yours: people saved in your phone are left alone.</li></ul>
</div>
<p><button id="go" class="go">Connect WhatsApp</button></p>
<div id="status" class="card" role="status" aria-live="polite" hidden>
  <div class="icon">
    <svg class="hg" width="44" height="44" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h12v4.5a6 6 0 0 1-3 5.2.6.6 0 0 0 0 .6 6 6 0 0 1 3 5.2V22H6v-4.5a6 6 0 0 1 3-5.2.6.6 0 0 0 0-.6A6 6 0 0 1 6 6.5z" fill="none" stroke="#1F7A5C" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.6 5.5h6.8L12 9.5z" fill="#8FD6B4"/><path d="M8 20h8l-4-4z" fill="#1F7A5C"/></svg>
    <span class="tick" aria-hidden="true">&#10003;</span><span class="cross" aria-hidden="true">!</span>
  </div>
  <p class="title" id="t"></p><p class="detail" id="d"></p>
  <a id="back" href="#" hidden>Take me back now</a>
</div>
<script nonce="${nonce}">
  var S = ${JSON.stringify(s)}, RETURN = ${JSON.stringify(returnTo ?? "").replace(/</g, "\\u003c")}, got = {}, seen = [], timer;
  var box = document.getElementById("status"), goBtn = document.getElementById("go"), intro = document.getElementById("intro"), back = document.getElementById("back");
  // kind: wait (hourglass), ok (tick), bad (needs another go)
  function show(kind, title, detail) {
    box.hidden = false; box.className = "card " + kind;
    document.getElementById("t").textContent = title; document.getElementById("d").textContent = detail || "";
    goBtn.parentNode.hidden = kind !== "bad"; intro.hidden = kind === "ok";
    if (kind === "bad") goBtn.textContent = "Try again";
  }
  function say(t) { show("bad", t, ""); }
  // Meta sends two things (a "finished" message and a sign-in code) and the page needs both. If one never arrives, say which, instead of waiting in silence.
  function waiting() {
    clearTimeout(timer);
    if (got.code && got.fin) return;
    if (got.fin) show("wait", "Almost there…", "Meta has confirmed your number. Waiting for its sign-in code.");
    else if (got.code) show("wait", "Almost there…", "Meta has signed you in. Waiting for it to finish.");
    timer = setTimeout(function () {
      if (got.code && got.fin) return;
      show("bad", (got.fin ? "Meta confirmed your number but didn't send the sign-in code." : got.code ? "Meta signed you in but never said it had finished." : "Nothing came back from Meta."),
        "Nothing has been saved. Press Try again. If it keeps happening, tell us this: " + (seen.length ? "Meta sent: " + seen.join(", ") : "Meta sent nothing") + ".");
    }, 20000);
  }
  function done(display) {
    show("ok", display ? "Connected to " + display : "Connected", RETURN ? "Taking you back…" : "You can close this page.");
    if (RETURN) { back.hidden = false; back.href = RETURN; setTimeout(function () { location.href = RETURN; }, 2500); }
  }
  function finish() {
    if (!got.code || !got.fin) { waiting(); return; }
    clearTimeout(timer);
    show("wait", "Connecting your number…", "This takes a few seconds. Please keep this page open.");
    fetch("/connect/whatsapp/finish", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ s: S, code: got.code, wabaId: got.wabaId, phoneNumberId: got.phoneNumberId }) })
      .then(function (r) { return r.json().then(function (j) { return [r.ok, j]; }); })
      .then(function (x) { if (x[0]) done(x[1].display); else show("bad", x[1].message, "Nothing has been saved."); })
      .catch(function () { show("bad", "Something went wrong.", "Please try again."); });
  }
  window.addEventListener("message", function (e) {
    if (!/facebook\\.com$/.test(new URL(e.origin).hostname)) return;
    try {
      var d = JSON.parse(e.data);
      if (d.type !== "WA_EMBEDDED_SIGNUP") return;
      seen.push(String(d.event).replace(/[^A-Z_]/g, "").slice(0, 60));
      // FINISH: a new number. FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING: a number from the WhatsApp Business app.
      if (d.event === "FINISH_ONLY_WABA") say("No number was added, so there's nothing to connect yet. Press Try again and choose or add a number.");
      else if (/^FINISH/.test(d.event)) { var dd = d.data || {}; seen.push("details: " + Object.keys(dd).join("/").replace(/[^a-z_\\/]/gi, "").slice(0, 80)); got.fin = true; got.wabaId = dd.waba_id || dd.wabaId || undefined; got.phoneNumberId = dd.phone_number_id || dd.phoneNumberId || undefined; finish(); }
      else if (d.event === "CANCEL") say(d.data && d.data.error_message ? "Meta reported a problem: " + d.data.error_message : "Stopped before the end. Press Try again.");
      else if (d.event === "ERROR") say("Meta reported a problem: " + (d.data && d.data.error_message || "unknown"));
    } catch (_) {}
  });
  window.fbAsyncInit = function () { FB.init({ appId: ${JSON.stringify(env.metaAppId)}, autoLogAppEvents: true, xfbml: false, version: ${JSON.stringify(env.graphApiVersion)} }); };
  goBtn.addEventListener("click", function () {
    got = {}; seen = []; clearTimeout(timer);
    show("wait", "Waiting for Meta's window", "Follow the steps in the window that just opened. Keep this page open: it updates by itself when you finish.");
    // Embedded Signup v5: which products are offered (new numbers and the WhatsApp Business app) is set in the Facebook Login for Business configuration.
    FB.login(function (r) { seen.push("login window closed" + (r && r.authResponse && r.authResponse.code ? " with a code" : " without a code")); if (r && r.authResponse && r.authResponse.code) { got.code = r.authResponse.code; finish(); } else if (!got.fin) say("Stopped before the end. Press Try again."); else waiting(); },
      { config_id: ${JSON.stringify(env.metaSignupConfigId)}, response_type: "code", override_default_response_type: true, extras: { version: "v5" } });
  });
</script>
<script nonce="${nonce}" async defer crossorigin="anonymous" src="https://connect.facebook.net/en_US/sdk.js"></script>
</body>`;

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const page = (msg: string) =>
  `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem;line-height:1.5"><p>${msg}</p></body>`;
