import { env } from "../env.js";
import type { GoogleTokens } from "./google.js";

// Google Business Profile: read reviews and post the owner's replies. Uses the platform's Google OAuth client with
// its own grant (scope business.manage), separate from Gmail and Calendar. Google has to approve the platform for
// the Business Profile APIs before this works for real.
export const GBP_SCOPES = ["openid", "email", "https://www.googleapis.com/auth/business.manage"];

export interface GbpLocation { account: string; location: string; title: string }
export interface GbpReview {
  name: string;            // accounts/{a}/locations/{l}/reviews/{r}
  reviewer: string;        // display name as shown on Google
  stars: number;           // 1 to 5
  comment: string;
  createdAt: string;
  replied: boolean;
}

/** The parts of a Business Profile we use to help fill in settings (Business Information API v1). */
export interface GbpProfile {
  regularHours?: { periods?: { openDay?: string; openTime?: { hours?: number; minutes?: number }; closeTime?: { hours?: number; minutes?: number } }[] };
  serviceItems?: {
    freeFormServiceItem?: { label?: { displayName?: string } };
    structuredServiceItem?: { serviceTypeId?: string };
    price?: { currencyCode?: string; units?: string };
  }[];
  websiteUri?: string;
}

export interface GoogleBusinessClient {
  authUrl(state: string, redirectUri: string): string;
  exchangeCode(code: string, redirectUri: string): Promise<GoogleTokens>;
  locations(token: string): Promise<GbpLocation[]>;
  reviews(token: string, loc: Pick<GbpLocation, "account" | "location">): Promise<GbpReview[]>;
  reply(token: string, reviewName: string, comment: string): Promise<void>;
  profile(token: string, location: string): Promise<GbpProfile>;
}

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

async function call(token: string, url: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) } });
  if (res.status === 204) return undefined;
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google Business Profile ${res.status}: ${json?.error?.message ?? "unknown error"}`);
  return json;
}

export const googleBusinessRest: GoogleBusinessClient = {
  authUrl(state, redirectUri) {
    const q = new URLSearchParams({
      client_id: env.googleClientId, redirect_uri: redirectUri, response_type: "code", scope: GBP_SCOPES.join(" "),
      access_type: "offline", prompt: "consent", state,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
  },
  async exchangeCode(code, redirectUri) {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: env.googleClientId, client_secret: env.googleClientSecret, grant_type: "authorization_code", code, redirect_uri: redirectUri }),
    });
    const json: any = await res.json();
    if (!res.ok) throw new Error(`Google token error: ${json.error_description ?? json.error}`);
    return { access_token: json.access_token, refresh_token: json.refresh_token, expires_at: Date.now() + (json.expires_in - 60) * 1000 };
  },
  async locations(token) {
    const accounts = (await call(token, "https://mybusinessaccountmanagement.googleapis.com/v1/accounts")).accounts ?? [];
    const out: GbpLocation[] = [];
    for (const a of accounts.slice(0, 5)) {
      const r = await call(token, `https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations?readMask=name,title&pageSize=100`);
      for (const l of r.locations ?? []) out.push({ account: a.name, location: l.name, title: l.title ?? "" });
    }
    return out;
  },
  async reviews(token, { account, location }) {
    // v4 reviews live under accounts/{a}/locations/{l}; the location name from the v1 API is "locations/{l}".
    const r = await call(token, `https://mybusiness.googleapis.com/v4/${account}/${location}/reviews?pageSize=50&orderBy=updateTime%20desc`);
    return (r.reviews ?? []).map((x: any) => ({
      name: x.name, reviewer: x.reviewer?.isAnonymous ? "" : x.reviewer?.displayName ?? "", stars: STARS[x.starRating] ?? 0,
      comment: x.comment ?? "", createdAt: x.createTime, replied: !!x.reviewReply,
    }));
  },
  async reply(token, reviewName, comment) {
    await call(token, `https://mybusiness.googleapis.com/v4/${reviewName}/reply`, { method: "PUT", body: JSON.stringify({ comment }) });
  },
  async profile(token, location) {
    const q = new URLSearchParams({ readMask: "regularHours,serviceItems,websiteUri" });
    return (await call(token, `https://mybusinessbusinessinformation.googleapis.com/v1/${location}?${q}`)) ?? {};
  },
};
