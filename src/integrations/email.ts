// Sending email from hello@heyworkbot.com (the website's sign-up codes and welcome emails), through Resend.
// Resend only sends: replies go to hello@heyworkbot.com, which forwards to the team's inbox.
// The API key is never logged or returned; error messages from Resend are passed on without it.

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Extra headers, e.g. List-Unsubscribe on the welcome emails. */
  headers?: Record<string, string>;
};

export interface EmailClient {
  send(msg: OutgoingEmail): Promise<{ id: string }>;
  /** A cheap real call: is the key accepted, and is heyworkbot.com verified for sending? */
  check(): Promise<{ ok: boolean; detail: string }>;
}

const API = "https://api.resend.com";
const key = () => process.env.RESEND_API_KEY?.trim() ?? "";
export const emailFrom = () => process.env.EMAIL_FROM?.trim() || "HeyWorkBot <hello@heyworkbot.com>";
export const emailReplyTo = () => process.env.EMAIL_REPLY_TO?.trim() || "hello@heyworkbot.com";

async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(15_000),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(`Resend ${res.status}: ${String(body?.message ?? body?.name ?? "request failed").slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  return body;
}

export const resend: EmailClient = {
  async send(msg) {
    const r = await call("/emails", {
      method: "POST",
      body: JSON.stringify({
        from: emailFrom(), to: [msg.to], reply_to: emailReplyTo(),
        subject: msg.subject, text: msg.text, html: msg.html, headers: msg.headers,
      }),
    });
    return { id: String(r.id) };
  },
  async check() {
    let r: any;
    try { r = await call("/domains"); }
    catch (e: any) {
      // A sending-only key (the safer kind) may send but not list domains.
      if (e?.status === 401 && /restricted|only send/i.test(String(e.message)))
        return { ok: true, detail: "Resend accepted the key (sending only, which is the safer kind). It can't see domain status: send yourself a sign-up code to check." };
      throw e;
    }
    const domain = (emailFrom().match(/@([^>\s]+)/)?.[1] ?? "").toLowerCase();
    const d = (r.data ?? []).find((x: any) => String(x.name).toLowerCase() === domain);
    if (!d) return { ok: false, detail: `The key works, but ${domain} isn't added in Resend yet. Add it under Domains and copy its DNS records.` };
    if (d.status !== "verified") return { ok: false, detail: `The key works, but ${domain} is "${d.status}" in Resend. Its DNS records may still be on their way: check again in an hour.` };
    return { ok: true, detail: `Resend accepted the key and ${domain} is verified for sending.` };
  },
};
