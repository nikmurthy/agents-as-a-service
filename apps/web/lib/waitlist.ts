/**
 * Adds an email to the waitlist by posting it to the platform's own server (POST /waitlist), which saves it.
 * The server gives the same answer whether or not the email was already on the list.
 * "check": the server has emailed a 6-digit code, which confirms the sign-up (verifyCode, POST /waitlist/verify).
 */

export type JoinResult = "joined" | "check" | "invalid" | "error";
export type VerifyResult = "verified" | "wrong" | "busy" | "error";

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

/** Another business's referral code (heyworkbot.com/?ref=CODE), remembered for the visit like the UTM tags. */
export function readRef(): string | undefined {
  const fromUrl = new URLSearchParams(window.location.search).get("ref")?.trim().toLowerCase();
  const ok = (v?: string | null) => (v && /^[a-z0-9]{6,12}$/.test(v) ? v : undefined);
  try {
    if (ok(fromUrl)) { sessionStorage.setItem("hwb-ref", fromUrl!); return fromUrl; }
    return ok(sessionStorage.getItem("hwb-ref"));
  } catch { return ok(fromUrl); }
}

export function normaliseEmail(raw: string) {
  return raw.trim().toLowerCase();
}

export function looksLikeEmail(email: string) {
  return email.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
}

/** from "cheat_sheet": the AI cheat sheet form, which isn't a free-trial sign-up, so no code or welcome emails. */
export async function joinWaitlist(rawEmail: string, from?: "cheat_sheet"): Promise<JoinResult> {
  const email = normaliseEmail(rawEmail);
  if (!looksLikeEmail(email)) return "invalid";
  try {
    const res = await fetch("/waitlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, ...readUtm(), ref: readRef(), from }),
    });
    if (res.ok) return (await res.json().catch(() => ({})))?.check ? "check" : "joined";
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

/** Confirms the sign-up with the 6-digit code from the email. */
export async function verifyCode(rawEmail: string, rawCode: string): Promise<VerifyResult> {
  const code = rawCode.replace(/\D/g, "");
  if (code.length !== 6) return "wrong";
  try {
    const res = await fetch("/waitlist/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: normaliseEmail(rawEmail), code }),
    });
    if (res.ok) return "verified";
    if (res.status === 400) return "wrong";
    if (res.status === 429) return "busy";
    return "error";
  } catch {
    return "error";
  }
}
