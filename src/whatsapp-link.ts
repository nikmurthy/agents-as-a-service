import { env } from "./env.js";
import { sign } from "./crypto.js";

/** Only send people back to our own admin app (same site we hand out links for, under /app), never anywhere else. */
export function safeReturn(url: unknown): string | undefined {
  if (typeof url !== "string" || url.length > 500) return undefined;
  try {
    const u = new URL(url);
    const ours = [env.publicBaseUrl, env.linkBaseUrl].map((b) => new URL(b).origin);
    if (!ours.includes(u.origin) || !/^\/app(\/|$)/.test(u.pathname)) return undefined;
    return u.href;
  } catch { return undefined; }
}

/** A signed, week-long link for the owner to connect their WhatsApp Business app number (Meta Embedded Signup). `returnTo` is where the page sends them once connected. */
export const whatsappConnectLink = (tenantId: string, returnTo?: string) => {
  const r = safeReturn(returnTo);
  return `${env.linkBaseUrl}/connect/whatsapp?s=${encodeURIComponent(sign({ t: tenantId, exp: Math.floor(Date.now() / 1000) + 7 * 86400, ...(r ? { r } : {}) }))}`;
};
