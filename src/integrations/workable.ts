import { BookingSystemError, http, USER_AGENT, type BookingPerson } from "./booking.js";

// Workable (recruitment): the owner adds a person who got in touch as a candidate on one of their jobs.
// The owner makes an API access token in Workable (Settings → Integrations → Access token) with the
// r_jobs and w_candidates scopes. Docs: https://workable.readme.io

export interface WorkableCreds { subdomain: string; token: string }
export interface WorkableClient {
  jobs(c: WorkableCreds): Promise<{ shortcode: string; title: string }[]>;
  addCandidate(c: WorkableCreds, shortcode: string, p: BookingPerson): Promise<{ id: string }>;
}

const call = (c: WorkableCreds, path: string, init: RequestInit = {}) => {
  if (!/^[a-z0-9-]{1,63}$/i.test(c.subdomain)) throw new BookingSystemError("The Workable account name is the part before .workable.com.");
  return http(`https://${c.subdomain}.workable.com/spi/v3${path}`, {
    ...init, what: "Workable", headers: { Authorization: `Bearer ${c.token.trim()}`, "Content-Type": "application/json", "User-Agent": USER_AGENT },
  });
};

export const workableApi: WorkableClient = {
  async jobs(c) {
    const r = await call(c, "/jobs?state=published&limit=100");
    return (r?.jobs ?? []).map((j: any) => ({ shortcode: String(j.shortcode), title: String(j.title) }));
  },
  async addCandidate(c, shortcode, p) {
    if (!p.email) throw new BookingSystemError("Workable needs an email address for a candidate, and we don't have one for this person.");
    const r = await call(c, `/jobs/${encodeURIComponent(shortcode)}/candidates`, { method: "POST", body: JSON.stringify({ sourced: true, candidate: {
      name: `${p.firstName} ${p.lastName}`.replace(/ Unknown$/, ""), firstname: p.firstName, lastname: p.lastName, email: p.email, phone: p.phone ?? undefined,
    } }) });
    return { id: String(r?.candidate?.id) };
  },
};
