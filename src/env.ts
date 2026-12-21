// All configuration comes from environment variables. See .env.example.
function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}
const opt = (name: string, fallback = "") => process.env[name] ?? fallback;

export const env = {
  get databaseUrl() { return req("DATABASE_URL"); },
  get publicBaseUrl() { return opt("PUBLIC_BASE_URL", "http://localhost:8080"); },
  /** Where links we hand to owners point (heyworkbot.com). OAuth callbacks and webhooks stay on publicBaseUrl, which Google and Meta already know. */
  get linkBaseUrl() { return opt("LINK_BASE_URL", "") || opt("PUBLIC_BASE_URL", "http://localhost:8080"); },
  get port() { return Number(opt("PORT", "8080")); },
  /** 32 random bytes, base64. Encrypts stored tokens. Generate: openssl rand -base64 32 */
  get dataEncryptionKey() { return req("DATA_ENCRYPTION_KEY"); },
  /** Signs OAuth state and webhook links. Generate: openssl rand -base64 32 */
  get signingSecret() { return req("SIGNING_SECRET"); },

  get agentMode(): "live" | "mock" { return opt("AGENT_MODE", "live") === "mock" ? "mock" : "live"; },
  get anthropicApiKey() { return opt("ANTHROPIC_API_KEY"); },

  // Meta / WhatsApp Cloud API
  get graphApiVersion() { return opt("GRAPH_API_VERSION", "v21.0"); },
  get waAppSecret() { return req("WA_APP_SECRET"); },          // verifies webhook signatures
  /** Optional: a second Meta app's secret, for webhooks from a second Meta app (e.g. a test app). */
  get waAppSecrets() { return [req("WA_APP_SECRET"), opt("PLATFORM_WA_APP_SECRET")].filter(Boolean); },
  get waVerifyToken() { return req("WA_VERIFY_TOKEN"); },      // webhook subscription handshake
  // Embedded Signup: lets a business connect the number they already use in the WhatsApp Business app.
  // Needs Meta Tech Provider status. META_APP_SECRET defaults to WA_APP_SECRET (same Meta app).
  get metaAppId() { return opt("META_APP_ID"); },
  get metaAppSecret() { return opt("META_APP_SECRET") || opt("WA_APP_SECRET"); },
  get metaSignupConfigId() { return opt("META_SIGNUP_CONFIG_ID"); },

  // Google (Gmail + Calendar)
  get googleClientId() { return req("GOOGLE_CLIENT_ID"); },
  get googleClientSecret() { return req("GOOGLE_CLIENT_SECRET"); },

  // Microsoft 365 / Outlook (optional): an app registration in Microsoft Entra. Owners sign in through a connect link.
  get microsoftClientId() { return req("MICROSOFT_CLIENT_ID"); },
  get microsoftClientSecret() { return req("MICROSOFT_CLIENT_SECRET"); },
  get microsoftReady() { return !!opt("MICROSOFT_CLIENT_ID") && !!opt("MICROSOFT_CLIENT_SECRET"); },

  /** Business owners and staff must sign in with two steps (an authenticator code). On unless set to "off". */
  get requireTwoStep() { return opt("REQUIRE_TWO_STEP", "on") !== "off"; },

  // Jobber (optional): a developer app at developer.getjobber.com. Owners then sign in to Jobber through a connect link.
  get jobberClientId() { return req("JOBBER_CLIENT_ID"); },
  get jobberClientSecret() { return req("JOBBER_CLIENT_SECRET"); },
  get jobberReady() { return !!opt("JOBBER_CLIENT_ID") && !!opt("JOBBER_CLIENT_SECRET"); },
  get jobberApiVersion() { return opt("JOBBER_API_VERSION", "2025-04-16"); },

  // Accounting (optional), for "Your team"'s bookkeeper: a free developer app with each provider.
  //  Xero: developer.xero.com (granular scopes). FreeAgent: dev.freeagent.com. QuickBooks: developer.intuit.com.
  get xeroClientId() { return req("XERO_CLIENT_ID"); },
  get xeroClientSecret() { return req("XERO_CLIENT_SECRET"); },
  get freeagentClientId() { return req("FREEAGENT_CLIENT_ID"); },
  get freeagentClientSecret() { return req("FREEAGENT_CLIENT_SECRET"); },
  get quickbooksClientId() { return req("QUICKBOOKS_CLIENT_ID"); },
  get quickbooksClientSecret() { return req("QUICKBOOKS_CLIENT_SECRET"); },
  /** Google has to approve the platform for the Business Profile APIs first; then set GOOGLE_BUSINESS_API=on. */
  get googleBusinessReady() { return opt("GOOGLE_BUSINESS_API") === "on" && !!opt("GOOGLE_CLIENT_ID") && !!opt("GOOGLE_CLIENT_SECRET"); },
  accountingReady(kind: "xero" | "freeagent" | "quickbooks"): boolean {
    const k = kind.toUpperCase();
    return !!opt(`${k}_CLIENT_ID`) && !!opt(`${k}_CLIENT_SECRET`);
  },

  // Checkatrade lead webhook (strategic accounts only): comma-separated source IPs allowed
  get checkatradeAllowedIps() { return opt("CHECKATRADE_ALLOWED_IPS").split(",").map((s) => s.trim()).filter(Boolean); },

  // Admin web app: Supabase Auth. Set SUPABASE_JWT_SECRET (legacy HS256 projects) or SUPABASE_URL (asymmetric keys, verified via JWKS).
  get supabaseUrl() { return opt("SUPABASE_URL"); },
  get supabaseAnonKey() { return opt("SUPABASE_ANON_KEY"); },
  get supabaseJwtSecret() { return opt("SUPABASE_JWT_SECRET"); },

  /** Who is emailed when the worker stops (comma-separated). Empty = the stall is only logged and shown on /health. */
  get alertEmails() { return opt("ALERT_EMAILS").split(",").map((e) => e.trim()).filter(Boolean); },

  /** Website sign-ups: welcome emails from hello@heyworkbot.com (Resend). Unset = sign-ups are saved and get no emails. */
  get emailReady() { return !!opt("RESEND_API_KEY").trim(); },
  /** Website sign-up forms must pass the human check (Cloudflare Turnstile). Unset = no check, as before. */
  get humanCheckReady() { return !!opt("TURNSTILE_SECRET_KEY").trim(); },
  /** The public website, for links in emails (unsubscribe). */
  get siteUrl() { return opt("SITE_URL", "https://heyworkbot.com").replace(/\/$/, ""); },

  get holdHours() { return Number(opt("HOLD_HOURS", "48")); },
};
