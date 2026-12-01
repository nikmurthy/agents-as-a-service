/**
 * Adds an email to the waitlist by posting it to the platform's own server (POST /waitlist), which saves it.
 * The server gives the same answer whether or not the email was already on the list.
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

export async function joinWaitlist(rawEmail: string): Promise<JoinResult> {
  const email = normaliseEmail(rawEmail);
  if (!looksLikeEmail(email)) return "invalid";
  try {
    const res = await fetch("/waitlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, ...readUtm() }),
    });
    if (res.ok) return "joined";
    if (res.status === 400) return "invalid";
    // Local preview (`npm run web:dev`, no platform server): behave as if it worked, so the page can be checked.
    if (res.status === 404 && process.env.NODE_ENV !== "production") {
      console.info("[waitlist] No platform server: pretending to save", { email, ...readUtm() });
      return "joined";
    }
    return "error";
  } catch {
    return "error";
  }
}
