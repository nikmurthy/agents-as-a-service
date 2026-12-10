# Sign-up emails from hello@heyworkbot.com

Website sign-ups ("Start your free trial") now confirm their email with a 6-digit code. Once confirmed, they get three
welcome emails from hello@heyworkbot.com:

| When | Subject | What it says |
| --- | --- | --- |
| Straight away | Welcome to HeyWorkBot | What happens next: reply with times for a set-up call; 2 weeks free once set up, up to 20 enquiries, no card |
| About 2 days later | Shall we get you set up? | A nudge to book, and what's handy to have ready |
| About 5 days later | What WorkBot does for you | How it works: your words, your OK on every reply, everything written down |

The series stops as soon as their email is on a business (People), or if they unsubscribe. Replies go to
hello@heyworkbot.com, which forwards to the team's inbox. The wording lives in `src/signup-emails.ts`.

- Sign-ups from before this change were never asked for a code. They're left alone: no emails.
- The AI cheat sheet form doesn't send a code or welcome emails.
- Until `RESEND_API_KEY` is set, sign-ups work as before (saved straight away, no emails). So it's safe to deploy first.
- Sign-ups who haven't typed their code show as "Email not confirmed" in Sign-ups and aren't counted in reports.
  A referral only counts once the email is confirmed.

## Setting it up (about 20 minutes, plus waiting for DNS)

Email is sent through Resend (free plan: 3,000 emails a month, 100 a day). Each sign-up uses about 4.

1. **Make a Resend account** at resend.com, under the business email.
2. **Add the domain**: Domains → Add domain → `heyworkbot.com`. Choose the **Ireland (eu-west-1)** region, so mail is
   sent from the EU. (Resend stores account data in the US either way; its DPA covers UK GDPR.)
3. **Add the DNS records** Resend shows (an MX and TXT record on a `send` subdomain, and a DKIM TXT record) wherever
   heyworkbot.com's DNS is managed. These don't touch the existing forwarding for hello@heyworkbot.com.
   Also add a DMARC record if there isn't one: TXT `_dmarc` → `v=DMARC1; p=none;`.
4. Wait for Resend to show the domain as **Verified** (often minutes, up to a day).
5. **Make an API key**: API Keys → Create → permission **Sending access**, domain **heyworkbot.com**.
6. **Save it in Bitwarden** as `RESEND_API_KEY` in the production project, then run the **Deploy production** workflow
   (it imports secrets into Fly).
7. In the team panel: **Platform → Sign-up emails → Test**. Then sign up on heyworkbot.com with your own email
   and check the code arrives (and isn't in junk).

## Privacy notice

The privacy notice should say that an email-sending provider sends sign-up codes and welcome emails, and that
people can unsubscribe from welcome emails at any time (every one has an unsubscribe link). It doesn't need to name Resend.
