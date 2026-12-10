# Website sign-ups: human check and welcome emails

## Human check (Cloudflare Turnstile)

Both website forms ("Start your free trial" and the AI cheat sheet) check the visitor is a person before saving
their email. Most people never see it: Cloudflare checks the browser quietly and only shows a tick box if it isn't
sure. There's no code to type. It's free and sets no tracking cookies. The hidden bot trap and the per-address limit
stay in place too.

Until both keys are set, the forms work as before, with no check.

1. Sign in at dash.cloudflare.com (a free account is fine; heyworkbot.com doesn't need to use Cloudflare's DNS).
2. **Turnstile → Add widget**: name "heyworkbot.com", hostname `heyworkbot.com`, widget mode **Managed**.
3. It gives a **site key** and a **secret key**. Save them in Bitwarden as `TURNSTILE_SITE_KEY` and
   `TURNSTILE_SECRET_KEY`, then run the **Deploy production** workflow.
4. Team panel: **Platform → Website human check → Test**, then sign up on heyworkbot.com yourself.

## Welcome emails from hello@heyworkbot.com

Free-trial sign-ups get three welcome emails:

| When | Subject | What it says |
| --- | --- | --- |
| Straight away | Welcome to HeyWorkBot | What happens next: reply with times for a set-up call; 2 weeks free once set up, up to 20 enquiries, no card |
| About 2 days later | Shall we get you set up? | A nudge to book, and what's handy to have ready |
| About 5 days later | What WorkBot does for you | How it works: your words, your OK on every reply, everything written down |

The series stops as soon as their email is on a business (People), or if they unsubscribe (every email has a link,
and mail apps get a one-click unsubscribe). The unsubscribe page offers two choices: stop the emails, or stop them and come off the free-trial list (their sign-up is deleted. Replies go to hello@heyworkbot.com, which forwards to the team's inbox.
The wording lives in `src/signup-emails.ts`. Sign-ups shows how many each person has had.

- People who signed up before this change get no emails. Neither does the AI cheat sheet form.
- Until `RESEND_API_KEY` is set, sign-ups are saved and get no emails. So it's safe to deploy first.

Email is sent through Resend (free plan: 3,000 emails a month, 100 a day; each sign-up uses 3).

1. Make a Resend account at resend.com.
2. **Domains → Add domain** → `heyworkbot.com`, region **Ireland (eu-west-1)**. (Resend stores account data in the
   US either way; its DPA covers UK GDPR.)
3. Add the DNS records Resend shows (MX and TXT on a `send` subdomain, plus a DKIM TXT record) wherever
   heyworkbot.com's DNS is managed. They don't touch the forwarding for hello@heyworkbot.com.
   Add a DMARC record too if there isn't one: TXT `_dmarc` → `v=DMARC1; p=none;`.
4. Wait for the domain to show **Verified** (often minutes, up to a day).
5. **API Keys → Create**: permission **Sending access**, domain **heyworkbot.com**.
6. Save it in Bitwarden as `RESEND_API_KEY`, then run **Deploy production**.
7. Team panel: **Platform → Sign-up emails → Test**, then sign up with your own email and check the welcome email
   arrives (and isn't in junk).

## Privacy notice

The privacy notice should say that sign-up forms use a bot check, that an email provider sends the welcome emails,
and that people can unsubscribe any time. It doesn't need to name Cloudflare or Resend.
