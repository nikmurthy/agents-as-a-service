# Google Business Profile approval

"Use my Google profile" in Settings (and the review-reply assistant) read a business's own Google Business Profile: opening hours, services and reviews. Google only allows this once it has approved HeyWorkBot's Google Cloud project for the Business Profile APIs, and once the OAuth app is verified for the `business.manage` scope. Until both are done, the site must not say that HeyWorkBot imports from Google. The backlog gate `google-business-approval` (backlog/gates.json) holds that claim back.

This is a job for Charlotte, in one sitting. Google changes these forms often, so check each step against the live Google pages (search "Business Profile APIs prerequisites" and "OAuth app verification") before sending anything.

## 1. Business Profile API access

1. Sign in to Google Cloud with the account that owns the HeyWorkBot project. Note the project number (Project settings).
2. Have a verified Google Business Profile that is at least 60 days old and active, for HeyWorkBot itself. Google asks for this. Check the live prerequisites page for the current rule.
3. Open the Business Profile API access request form from Google's "Business Profile APIs" documentation and submit it with the project number and the details below.
4. Wait for Google's email. Until it arrives, the API calls fail with a quota of zero. Approval can take days.
5. After approval, enable the Business Profile APIs the app calls in the project (Business Information, Account Management, and the review APIs) under APIs and services.

### What to write for the use case

Say only what is true and what the app does today:

- HeyWorkBot is software for sole traders and small teams. Each business signs in and connects its own Google Business Profile.
- We read that business's own opening hours and services, once, to fill in its Set-up so the owner does not have to type them. The owner reviews and saves them.
- We read that business's new reviews and write a suggested reply. The owner approves each reply before anything is posted publicly.
- We only ever access profiles the signed-in owner manages. We do not read other people's profiles, do not sell or share the data, and the owner can disconnect at any time.

## 2. OAuth consent screen and verification (`business.manage`)

This overlaps with the Gmail verification in backlog item HWB-029, so do both together: one consent screen, one verification.

1. In the same Google Cloud project, open Google Auth Platform (OAuth consent screen). Check the app name is HeyWorkBot, the support email and developer email are set, and the authorised domain is heyworkbot.com.
2. Add the `https://www.googleapis.com/auth/business.manage` scope alongside the Gmail scopes already listed.
3. The home page, privacy policy and terms must be on heyworkbot.com and say what Google data is used for. Check that the privacy policy covers Business Profile data before submitting.
4. Submit for verification. Google will ask for a short screen recording showing the consent screen and how each scope is used, and a written reason for each scope. Reuse the answers in section 1.
5. Answer any follow-up emails from Google's review team. Verification can take weeks, and sensitive and restricted scopes may need extra review.

## 3. When it is done

1. Set `"cleared": true` for `google-business-approval` in backlog/gates.json (and `google-verification` when HWB-029 finishes).
2. Only then add site copy that says WorkBot can read hours and services from a Google Business Profile.
