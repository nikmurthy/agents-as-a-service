import type { GoogleClient } from "./google.js";
import { googleRest } from "./google.js";
import type { WhatsAppClient } from "./whatsapp.js";
import { whatsAppCloud } from "./whatsapp.js";
import type { BookingKind, BookingSystemClient } from "./booking.js";
import { cliniko } from "./cliniko.js";
import { halaxy } from "./halaxy.js";
import { calendly } from "./calendly.js";
import { jobberApi, type JobberClient } from "./jobber.js";
import { workableApi, type WorkableClient } from "./workable.js";
import { microsoftGraph, type MicrosoftClient } from "./microsoft.js";
import { metaDm, type MetaDmClient } from "./meta-dm.js";
import { googleBusinessRest, type GoogleBusinessClient } from "./google-business.js";
import { xero, freeagent, quickbooks, type AccountingClient, type AccountingKind } from "./accounting.js";
import { resend, type EmailClient } from "./email.js";
import { turnstile, type HumanCheckClient } from "./human-check.js";

// One place to swap real clients for fakes (tests) or alternatives (e.g. Microsoft Graph for Outlook later).
export const clients: {
  google: GoogleClient; whatsapp: WhatsAppClient;
  booking: Record<BookingKind, BookingSystemClient>; jobber: JobberClient; workable: WorkableClient; microsoft: MicrosoftClient; metaDm: MetaDmClient;
  accounting: Record<AccountingKind, AccountingClient>; googleBusiness: GoogleBusinessClient; email: EmailClient; humanCheck: HumanCheckClient;
} = {
  google: googleRest,
  whatsapp: whatsAppCloud,
  booking: { cliniko, halaxy, calendly },
  jobber: jobberApi,
  workable: workableApi,
  microsoft: microsoftGraph,
  metaDm,
  accounting: { xero, freeagent, quickbooks },
  googleBusiness: googleBusinessRest,
  email: resend,
  humanCheck: turnstile,
};
