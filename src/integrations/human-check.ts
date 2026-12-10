// The website's human check: Cloudflare Turnstile. The browser gets a token from the widget; the server checks it
// once with Cloudflare (siteverify) before saving a sign-up. Free, no puzzles for most people, no tracking cookies.

export interface HumanCheckClient {
  /** True if Cloudflare says this token came from a person passing the check (each token works once, for 5 minutes). */
  verify(token: string, ip?: string): Promise<boolean>;
}

export const turnstile: HumanCheckClient = {
  async verify(token, ip) {
    const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY?.trim() ?? "", response: token.slice(0, 2048) });
    if (ip) body.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Turnstile ${res.status}`);
    const r: any = await res.json();
    return r?.success === true;
  },
};
