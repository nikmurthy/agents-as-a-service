import { env } from "../env.js";

// Facebook Messenger and Instagram direct messages, through the business's Facebook Page (Meta Graph API).
// The same Meta app as WhatsApp. Needs the pages_messaging and instagram_manage_messages permissions (Meta app review).

export interface DmSender { pageId: string; pageToken: string }
export interface PageInfo { id: string; name: string; instagram?: { id: string; username?: string } }

export interface MetaDmClient {
  /** Checks the Page token and finds the Page's linked Instagram account, if any. */
  pageInfo(pageId: string, pageToken: string): Promise<PageInfo>;
  /** Asks Meta to send this Page's messages (and its Instagram's) to our webhook. */
  subscribe(pageId: string, pageToken: string): Promise<void>;
  /** The person's name, if Meta shares it. */
  profileName(from: DmSender, kind: "facebook" | "instagram", userId: string): Promise<string | undefined>;
  send(from: DmSender, kind: "facebook" | "instagram", recipientId: string, text: string): Promise<{ id: string }>;
}

const graph = (path: string) => `https://graph.facebook.com/${env.graphApiVersion}${path}`;

async function call(url: string, token: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) } });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Meta ${res.status}: ${json?.error?.message ?? "unknown error"}`);
  return json;
}

export const metaDm: MetaDmClient = {
  async pageInfo(pageId, pageToken) {
    const r = await call(graph(`/${encodeURIComponent(pageId)}?fields=id,name,instagram_business_account{id,username}`), pageToken);
    return { id: String(r.id), name: String(r.name), instagram: r.instagram_business_account ? { id: String(r.instagram_business_account.id), username: r.instagram_business_account.username } : undefined };
  },
  async subscribe(pageId, pageToken) {
    await call(graph(`/${encodeURIComponent(pageId)}/subscribed_apps?subscribed_fields=messages`), pageToken, { method: "POST" });
  },
  async profileName(from, kind, userId) {
    try {
      const r = await call(graph(`/${encodeURIComponent(userId)}?fields=${kind === "facebook" ? "first_name,last_name" : "name,username"}`), from.pageToken);
      return kind === "facebook" ? [r.first_name, r.last_name].filter(Boolean).join(" ") || undefined : r.name || r.username || undefined;
    } catch { return undefined; }   // not every account shares a name: fine
  },
  async send(from, _kind, recipientId, text) {
    // Messenger and Instagram replies both go through the Page's /messages, as a reply within 24 hours.
    const r = await call(graph(`/${encodeURIComponent(from.pageId)}/messages`), from.pageToken, { method: "POST",
      body: JSON.stringify({ recipient: { id: recipientId }, messaging_type: "RESPONSE", message: { text } }) });
    return { id: String(r.message_id ?? "") };
  },
};
