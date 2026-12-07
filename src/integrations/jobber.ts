import { env } from "../env.js";
import { BookingSystemError, USER_AGENT, type BookingPerson } from "./booking.js";

// Jobber (field-service software for trades): new enquiries become a client and a request in Jobber.
// Needs a Jobber developer app (developer.getjobber.com) with JOBBER_CLIENT_ID / JOBBER_CLIENT_SECRET, and the
// owner signs in to Jobber once through our connect link. GraphQL API.

export interface JobberTokens { access_token: string; refresh_token: string; expires_at: number }

export interface JobberClient {
  authUrl(state: string, redirectUri: string): string;
  exchangeCode(code: string, redirectUri: string): Promise<JobberTokens>;
  refresh(t: JobberTokens): Promise<JobberTokens>;
  account(token: string): Promise<{ id: string; name: string }>;
  createClient(token: string, p: BookingPerson): Promise<{ id: string }>;
  createRequest(token: string, clientId: string, title: string): Promise<{ id: string }>;
}

const BASE = "https://api.getjobber.com/api";

async function tokenCall(body: Record<string, string>): Promise<JobberTokens> {
  const res = await fetch(`${BASE}/oauth/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
    body: new URLSearchParams({ client_id: env.jobberClientId, client_secret: env.jobberClientSecret, ...body }),
  });
  if (!res.ok) throw new BookingSystemError(`Jobber sign-in failed (${res.status}). Connect Jobber again.`);
  const r: any = await res.json();
  // Jobber access tokens last an hour.
  return { access_token: r.access_token, refresh_token: r.refresh_token ?? body.refresh_token, expires_at: Date.now() + 55 * 60_000 };
}

async function gql(token: string, query: string, variables: Record<string, unknown> = {}) {
  const res = await fetch(`${BASE}/graphql`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "X-JOBBER-GRAPHQL-VERSION": env.jobberApiVersion, "User-Agent": USER_AGENT },
    body: JSON.stringify({ query, variables }),
  });
  if (res.status === 401) throw new BookingSystemError("Jobber didn't accept the sign-in. Connect Jobber again.");
  if (!res.ok) throw new BookingSystemError(`Jobber said ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const r: any = await res.json();
  if (r.errors?.length) throw new BookingSystemError(`Jobber: ${r.errors.map((e: any) => e.message).join("; ").slice(0, 300)}`);
  return r.data;
}
const userErrors = (x: any) => { if (x?.userErrors?.length) throw new BookingSystemError(`Jobber: ${x.userErrors.map((e: any) => e.message).join("; ")}`); };

export const jobberApi: JobberClient = {
  authUrl: (state, redirectUri) => `${BASE}/oauth/authorize?` + new URLSearchParams({ response_type: "code", client_id: env.jobberClientId, redirect_uri: redirectUri, state }),
  exchangeCode: (code, redirectUri) => tokenCall({ grant_type: "authorization_code", code, redirect_uri: redirectUri }),
  refresh: (t) => tokenCall({ grant_type: "refresh_token", refresh_token: t.refresh_token }),
  async account(token) {
    const d = await gql(token, "query { account { id name } }");
    return { id: String(d.account.id), name: String(d.account.name) };
  },
  async createClient(token, p) {
    const d = await gql(token, "mutation($input: ClientCreateInput!) { clientCreate(input: $input) { client { id } userErrors { message } } }", { input: {
      firstName: p.firstName, lastName: p.lastName,
      emails: p.email ? [{ description: "MAIN", primary: true, address: p.email }] : [],
      phones: p.phone ? [{ description: "MAIN", primary: true, number: p.phone }] : [],
    } });
    userErrors(d.clientCreate);
    return { id: String(d.clientCreate.client.id) };
  },
  async createRequest(token, clientId, title) {
    const d = await gql(token, "mutation($input: RequestCreateInput!) { requestCreate(input: $input) { request { id } userErrors { message } } }", { input: { clientId, title } });
    userErrors(d.requestCreate);
    return { id: String(d.requestCreate.request.id) };
  },
};
