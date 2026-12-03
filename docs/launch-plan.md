# Three-day launch plan

*Written 3 Dec 2026. Goal for Sat 5 Dec: **the first real business is answering real enquiries through HeyWorkBot**, and **the waitlist launch push has started** (target: 300 sign-ups before Christmas).*

Already done: heyworkbot.com is live with the approved design, a working waitlist, privacy page and PostHog visit counts. The team panel (/admin) and client panel (/app) are deployed.

Items marked **(you)** need the owner: an account, a payment, a legal detail or a decision. Everything else can be done by Claude Code.

---

## Day 1 (Thu): get the first business working end to end

The first business is **The Health Nutritionist** on the practitioner pack. It's your own business, so you can test safely and approve every reply.

1. **(you) Claude API credit.** In the Claude Console, add credit to the account behind `ANTHROPIC_API_KEY`. Then go to /admin → **Keys** → **Test**.
2. **(you) Google sign-in for Gmail and Calendar.**
   - In Google Cloud → OAuth consent screen, add your own Google account as a **test user**.
   - While the Google app is in *Testing*, connections expire every 7 days. That's fine for the first business: reconnect weekly.
   - Start Google verification now (see "Not in three days" below).
3. **Create the business:**
   ```bash
   npm run prod:tenant -- create --slug health-nutritionist --name "The Health Nutritionist" --pack practitioner \
     --owner "Charlotte Turner-Murthy" --owner-whatsapp <your mobile>
   ```
   Open the printed link and connect Gmail and Google Calendar.
4. **(you) Settings, before switching it on** (Supabase → `tenants.settings`, or the Flows / Settings screens in /app):
   - real prices and hours
   - sign-off ("Charlotte")
   - service area (online / Bristol)
   - booking: your booking-system link (e.g. Halaxy) or "I'll arrange a time myself"
   - reply tone, with 2–3 "write like me" examples from your own sent emails
5. **Website form (optional):** `npm run prod:tenant -- add-form --slug health-nutritionist` prints a webhook URL to add to the contact form on healthnutritionist.co.uk.
6. **Switch on and test:**
   ```bash
   npm run prod:tenant -- activate --slug health-nutritionist
   ```
   - From a different email address, send a realistic enquiry.
   - Check the draft arrives in /app, edit it, approve it, and confirm the email goes out.
   - Check the booking link or held times are right, and that the audit trail shows every step.
   - Also try one awkward message (a complaint, or a medical question) and check it's handed to you, not answered.

**WhatsApp:** real customers' WhatsApp needs Meta *Tech Provider* approval, which takes weeks. **(you) Apply today** (`docs/whatsapp-setup.md`, Part B). Launch on email and the website form; test WhatsApp with Meta's test numbers (Part A).

## Day 2 (Fri): make it safe to rely on

1. **Live on real enquiries.** Leave every reply on "approve first". Don't switch on any automation offers yet.
2. **(you) Privacy notice details**, then remove the "Nearly final" banner on /privacy:
   - legal or company name and registered address
   - ICO registration number (register at ico.org.uk if the company isn't registered yet)
   - contact email for privacy requests
   - confirmation that the Supabase, Fly and PostHog agreements include UK safeguards for data sent abroad
3. **(you) PostHog:** set data retention to 12 months (Settings → Project), as the notice promises.
4. **(you) Health data.** The practitioner pack handles health details. Do a short DPIA for it before relying on it. Claude Code can draft one for you to check.
5. **(you) Prices.** Merge PR #36 so the page says "Price coming soon", or put real prices in `apps/web/lib/plans.ts`.
6. **Watch it for a day.** Note every reply you had to change. Feed the changes back into the tone examples and rules.

## Day 3 (Sat): start the waitlist push

Use a tagged link for each channel, so the waitlist table and PostHog show which channel works:

| Channel | Link |
|---|---|
| LinkedIn | `https://heyworkbot.com/?utm_source=linkedin&utm_medium=social&utm_campaign=launch` |
| Facebook groups | `https://heyworkbot.com/?utm_source=facebook&utm_medium=group&utm_campaign=launch` |
| WhatsApp (your contacts) | `https://heyworkbot.com/?utm_source=whatsapp&utm_medium=direct&utm_campaign=launch` |
| Email to your network | `https://heyworkbot.com/?utm_source=email&utm_medium=direct&utm_campaign=launch` |

Where to post: your LinkedIn; local Bristol business and trades groups on Facebook; people you already use (barber, fitters, practitioners you know); your corporate wellness contacts, who can pass it on. People who join can now share it on WhatsApp themselves (PR #36).

### Draft posts (edit to sound like you)

**LinkedIn**
> Small businesses lose work because they can't reply fast enough. The fitter is on their knees all day; the practitioner is with clients back to back.
>
> So I've been building HeyWorkBot. It answers enquiries the way you would — your words, your prices, your rules — plans the day's jobs in a sensible order, and checks in with you on anything tricky. Nothing goes to a customer until you've said yes, and there's a plain-English record of everything it did.
>
> I'm starting with a handful of one-to-three person businesses. If that's you, or someone you know, the waitlist is open: [link]

**WhatsApp to people you know**
> Hi [name], I've built something for small businesses like yours: it answers enquiries the way you would and checks with you before anything's sent. I'm letting a few people try it first, so if you're interested, pop your email in here: [link]

**Facebook group**
> Anyone else lose jobs because they couldn't reply quickly enough? I've built HeyWorkBot, which answers enquiries in your own words while you're working and checks with you on anything tricky. There's a waitlist if you'd like to try it early: [link]

---

## Not in three days (start now, they take weeks)
- **Google app verification.** Reading Gmail is a restricted scope, so it needs an annual independent security assessment.
- **Meta Tech Provider** approval and WhatsApp Embedded Signup.
- **Billing (Stripe) and self-serve sign-up**, so you don't set up every business by hand.
- **Infrastructure:**
  - separate development and production Supabase projects
  - restrict database network access to Fly
  - move Google Cloud and Fly to a business account
