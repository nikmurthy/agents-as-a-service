/**
 * Adds an email to the waitlist in Supabase, with the public (anon) key. The site is served by the platform's own
 * server, which gives out the Supabase address and public key at /admin/config.json (the admin app uses the same). The database only lets that key add a row:
 * it can't read the list, so a duplicate is reported by the database refusing it (409), never by looking it up.
 */

export type JoinResult = "joined" | "invalid" | "error";

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign"] as const;
type Utm = Partial<Record<(typeof UTM_KEYS)[number], string>>;
const STORE = "hwb-utm";

/** UTM tags from this visit's link. Remembered for the visit, so they survive a look at the privacy page. */
export function readUtm(): Utm {
  const fromUrl: Utm = {};
  const params = new URLSearchParams(window.location.search);
  for (const k of UTM_KEYS) {
    const v = params.get(k)?.trim().slice(0, 100);
    if (v) fromUrl[k] = v;
  }
  try {
    if (Object.keys(fromUrl).length) sessionStorage.setItem(STORE, JSON.stringify(fromUrl));
    else return JSON.parse(sessionStorage.getItem(STORE) ?? "{}") as Utm;
  } catch { /* storage blocked: the link's own tags are enough */ }
  return fromUrl;
}

export function normaliseEmail(raw: string) {
  return raw.trim().toLowerCase();
}

export function looksLikeEmail(email: string) {
  return email.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
}

async function supabaseConfig(): Promise<{ url?: string; key?: string }> {
  try {
    const res = await fetch("/admin/config.json", { cache: "no-store" });
    if (!res.ok) return {};
    const c = (await res.json()) as { supabaseUrl?: string | null; supabaseAnonKey?: string | null };
    return { url: c.supabaseUrl ?? undefined, key: c.supabaseAnonKey ?? undefined };
  } catch {
    return {};
  }
}

export async function joinWaitlist(rawEmail: string): Promise<JoinResult> {
  const email = normaliseEmail(rawEmail);
  if (!looksLikeEmail(email)) return "invalid";

  const { url, key } = await supabaseConfig();
  if (!url || !key) {
    // Local preview (`npm run web:dev`, no platform server): behave as if it worked, so the page can be checked.
    if (process.env.NODE_ENV !== "production") {
      console.info("[waitlist] No Supabase keys set: pretending to save", { email, ...readUtm() });
      await new Promise((r) => setTimeout(r, 600));
      return "joined";
    }
    return "error";
  }

  try {
    const res = await fetch(`${url}/rest/v1/waitlist`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ email, ...readUtm() }),
    });
    if (res.ok || res.status === 409) return "joined"; // 409: already on the list, which is fine
    if (res.status === 400) return "invalid";
    return "error";
  } catch {
    return "error";
  }
}
