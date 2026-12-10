# Website sign-ups: human check and welcome emails

## Human check (Cloudflare Turnstile)

Both website forms ("Start your free trial" and the AI cheat sheet) check the visitor is a person before saving
their email. Most people never see it: Cloudflare checks the browser quietly and only shows a tick box if it isn't
sure. The hidden bot trap and the per-address limit stay in place too. Keys: `TURNSTILE_SITE_KEY`,
`TURNSTILE_SECRET_KEY` (Bitwarden). Status and test: team panel → Platform.

## Welcome emails from hello@heyworkbot.com (Resend)

Free-trial sign-ups get three welcome emails:

| When | Subject | What it says |
| --- | --- | --- |
| Straight away | Welcome to HeyWorkBot | What happens next: reply with times for a set-up call; 2 weeks free once set up, up to 20 enquiries, no card |
| About 2 days later | Shall we get you set up? | A nudge to book, and what's handy to have ready |
| About 5 days later | What WorkBot does for you | How it works: your words, your OK on every reply, everything written down |

The series stops as soon as their email is on a business (People), or if they unsubscribe. The unsubscribe page
offers two choices: stop the emails, or stop them and come off the free-trial list (their sign-up is deleted). Mail
apps' one-click unsubscribe only stops the emails. Replies go to hello@heyworkbot.com, which forwards to the team's
inbox. The wording lives in `src/signup-emails.ts`; Sign-ups shows how many each person has had.

- People who signed up before 10 December 2026 get no emails. Neither does the AI cheat sheet form.
- Key: `RESEND_API_KEY` (Bitwarden, sending-only). Without it, sign-ups are saved and get no emails.
- Delivery problems: check Resend's Emails log.
