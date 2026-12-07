# Other platforms: booking systems and job systems

A business can connect the system it already works in. Everything is in **Connections** in the admin app.

## Showing or hiding them (team admin → Integrations)

Each integration, including Outlook, is **Hidden** (the default), shown to **Chosen businesses** (for a trial) or shown to **Everyone**. A business only sees the card in Connections, and can only connect, when it's shown to them.
- The HeyWorkBot team can always see and connect a hidden one for a business, marked "Hidden from this business".
- Hiding doesn't switch off businesses already connected, so no booking breaks halfway through. To stop one, disconnect it in that business's Connections.
- The page shows how many businesses are connected and how many have a problem.
- Changes are kept in `platform_settings` and recorded in the audit trail (`platform.integration_visibility`).

## Outlook (Microsoft 365)

Outlook works like Gmail plus Google Calendar. One Microsoft sign-in creates two connections, `outlook` (mail) and `outlook_calendar`.
- **Reading:** the inbox is read every minute with Graph's delta query, starting from the moment of connecting.
- **Replying:** replies to an email go into the customer's own thread (`/messages/{id}/reply`). Anything else, such as a website form enquiry, goes as a fresh email.
- **Calendar:** held times go into the Outlook calendar as tentative events, then become busy once confirmed.
- **Code:** `src/integrations/microsoft.ts` and `src/channels/outlook-poll.ts`. `diary()` in `src/calendar.ts` puts Google and Outlook calendars behind the same four calls.

## Facebook Messenger and Instagram

The business connects its Facebook Page with the Page ID and a Page access token. If an Instagram professional account is linked to the Page, it can be connected at the same time.
- **Connecting:** the token is checked with Meta, the Page is subscribed to our webhook, and the token is stored encrypted.
- **Incoming:** messages arrive at `/webhooks/meta`. This uses the same Meta app, signature and verify token as WhatsApp. Each one becomes an enquiry like any other, with the person known by Meta's ID for them on that Page.
- **Replying:** replies go back through the Page (`/{page-id}/messages`), only within 24 hours of the person's last message. After that, the owner is told to answer in the Facebook or Instagram app.
- **Platform set-up:**
  1. In the Meta app, add the Messenger and Instagram products.
  2. Subscribe the Page webhook (fields: `messages`) to `https://<PUBLIC_BASE_URL>/webhooks/meta` with `WA_VERIFY_TOKEN`.
  3. Request `pages_messaging`, `pages_manage_metadata` and `instagram_manage_messages` in App Review.
  4. Until approved, it works only for people with a role on the app.

## Website forms (Wix, Squarespace, Shopify and others)

Any form builder that can send a webhook can post to the business's website-form link (Connections → Website form). The name, email, phone and message are found wherever the builder puts them.
- **Supported shapes:** flat fields, `{ fields }`, `{ data }`, label/value lists, and nested contact details.
- **Wix:** Automations → "Form submitted" → "Send an HTTP request" to the link.
- **Squarespace, Netlify, Formspree, Zapier:** post the form to the link.
- **Shopify:** the contact form has no webhook. Either use Shopify Flow's "Send HTTP request", or let the contact-form emails arrive in the connected Gmail or Outlook, where they're read like any email.

## How it fits together

- **Booking systems (Cliniko, Halaxy, Calendly).** Free times come from the system instead of Google Calendar plus working hours. Times we offer a customer are kept free on our side (a hold) while they choose. Nothing goes into the booking system until the customer picks a time. Then code (not an agent) adds or finds the person and makes the booking. If the system says no, the time stays held. The reply waits for the owner, flagged with the reason. Cancelling a confirmed booking here, or erasing the person, cancels it in the system too. Only one booking system is active at a time. If Google Calendar is also connected, its busy times are taken out as well.
- **Job systems (Jobber, Workable).** A person who gets in touch is added once. `external_records` remembers what was made, so nothing is added twice.
  - Jobber adds each new enquiry automatically (a client plus a request). The owner can switch that to "only when I tap Add to Jobber".
  - Workable is only ever one tap by the owner, because not everyone who gets in touch is a candidate.
- Keys and tokens are stored with `encryptJson` and never shown again. Agents never see contact details: the booking agent only ever sees times. The audit trail records each step (`booking.made_in_system`, `lead.pushed`, and failures) with no message text.
- The code is in `src/integrations/{booking,cliniko,halaxy,calendly,jobber,workable}.ts`, `src/booking-systems.ts`, `src/lead-push.ts` and `src/calendar.ts`. Tests use the fakes in `test/fakes.ts`. The real clients are checked against a recorded `fetch` in `test/booking-clients.test.ts`.

## What each business needs

| System | Where they get it | Notes |
|---|---|---|
| **Cliniko** | My info → Manage API keys → Add an API key | The key ends in its region (e.g. `-uk2`). With more than one practitioner, connecting lists them to pick from. Appointment types are matched to services by name, then by length. |
| **Halaxy** | Halaxy's API access (a paid add-on from Halaxy) | They need a client ID and secret, plus their Organization ID, PractitionerRole ID (`PR-…`) and the fee (ChargeItemDefinition) to put on bookings. UK and EU practices use `eu-api.halaxy.com`. |
| **Calendly** | Integrations → API and webhooks → Personal access tokens | Reading free times works on any plan. Booking needs a paid plan (the Scheduling API) and the customer's email address. Without an email, the reply goes to the owner. |
| **Jobber** | Signs in through a connect link we make | Needs our Jobber developer app first (below). |
| **Workable** | Settings → Integrations → Access token (read jobs, write candidates) | They pick one open job. A candidate needs an email address. |

## Platform set-up (once)

- **Microsoft (Outlook):**
  1. In the Microsoft Entra admin centre → App registrations → New registration, choose "Accounts in any organisational directory and personal Microsoft accounts".
  2. Set the web redirect URL to `https://<PUBLIC_BASE_URL>/oauth/microsoft/callback`.
  3. Under API permissions, add the delegated permissions `offline_access`, `User.Read`, `Mail.Read`, `Mail.Send` and `Calendars.ReadWrite`.
  4. Make a client secret.
  5. Set `MICROSOFT_CLIENT_ID` and `MICROSOFT_CLIENT_SECRET`.
  6. Publisher verification lets businesses sign in without an "unverified" warning.

- **Jobber:**
  1. Create an app at developer.getjobber.com.
  2. Set its redirect URL to `https://<PUBLIC_BASE_URL>/oauth/jobber/callback`, with scopes to read the account and write clients and requests.
  3. Set `JOBBER_CLIENT_ID` and `JOBBER_CLIENT_SECRET`. Set `JOBBER_API_VERSION` only to override the default.
  4. Before going live, check the GraphQL version header against Jobber's current version.
- **Halaxy:** each practice buys API access from Halaxy. There is nothing to set up on our side.

## Not possible yet

| System | Why | Until then |
|---|---|---|
| Tradify | No public API | Booking link, or the owner arranges |
| Fresha | No public API for bookings | Fresha booking link |
| Phorest | Partner access, which the salon asks Phorest for | Phorest booking link |
| ResDiary | Paid, and the docs are only for partners | ResDiary booking link |
| Bullhorn, Vincere | Partner approval needed | Owner adds people themselves |

## Checked against real accounts?

No. Each client follows the platform's published API docs, and the tests check the requests we send. Before the first real business uses one, connect a test account and make one booking end to end. Look first at:
- Cliniko's patient search by email
- Halaxy's `$find` results and patient search
- Calendly's Scheduling API on a paid plan
- Jobber's GraphQL version
