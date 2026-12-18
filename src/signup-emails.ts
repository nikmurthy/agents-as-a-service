import type { OutgoingEmail } from "./integrations/email.js";

// The welcome series a free-trial sign-up gets from hello@heyworkbot.com.
// Warm, plain UK English, no prices (they stay off the public side until a business is on its trial), no names.
// Each email is plain text plus a simple HTML version in the HeyWorkBot colours.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Block = { p: string } | { list: string[] };

function render(blocks: Block[], footer: string, unsubscribeUrl?: string): { text: string; html: string } {
  const text = blocks.map((b) => ("p" in b ? b.p : b.list.map((x, i) => `${i + 1}. ${x}`).join("\n"))).join("\n\n")
    + `\n\n--\n${footer}${unsubscribeUrl ? `\nTo unsubscribe, go to: ${unsubscribeUrl}` : ""}\n`;
  // Classes carry the colours so the dark-mode rules below can override them; the inline styles are the light look.
  const body = blocks.map((b) =>
    "p" in b ? `<p class="body" style="margin:0 0 16px;font-size:16px;line-height:1.55;color:#3E4C48">${esc(b.p)}</p>`
    : `<ol class="body" style="margin:0 0 16px;padding-left:22px;font-size:16px;line-height:1.55;color:#3E4C48">${b.list.map((x) => `<li style="margin:0 0 6px">${esc(x)}</li>`).join("")}</ol>`).join("");
  // Dark mode: mail apps that follow the phone/computer setting use these colours (on-dark palette from the brand rules).
  // Apps that don't read them (Gmail's own dark mode) invert the light colours themselves.
  const html = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
@media (prefers-color-scheme:dark){
  .page{background:#0F2A24 !important}
  .card{background:#16372F !important;border-color:#24473F !important}
  .body,.body li{color:#E4EEEA !important}
  .logo-a{color:#E4EEEA !important}
  .logo-b{color:#8FD6B4 !important}
  .foot,.foot a{color:#C9D8D2 !important}
}
</style></head><body class="page" bgcolor="#F4F6F3" style="margin:0;padding:0;background:#F4F6F3">
<div class="page" style="max-width:560px;margin:0 auto;padding:32px 20px;font-family:Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif">
<p style="margin:0 0 24px;font-size:22px;font-weight:700;letter-spacing:-0.03em"><span class="logo-a" style="color:#0F2A24">HeyWork</span><span class="logo-b" style="color:#1F7A5C">Bot</span></p>
<div class="card" style="background:#FFFFFF;border:1px solid #E1E6E2;border-radius:12px;padding:28px 24px">${body}</div>
<p class="foot" style="margin:20px 4px 0;font-size:13px;line-height:1.5;color:#5A6662">${esc(footer)}${unsubscribeUrl ? ` <a href="${esc(unsubscribeUrl)}" style="color:#5A6662">Click here to unsubscribe</a>.` : ""}</p>
</div></body></html>`;
  return { text, html };
}

const SIGN_OFF = "The HeyWorkBot team";
const WHY = "You're receiving this because you signed up to the HeyWorkBot free trial at heyworkbot.com.";

/** The welcome series, in order: right away, about 2 days later, about 5 days later. */
export const WELCOME_DELAYS_DAYS = [0, 2, 5] as const;

/** The quiet-fortnight offer runs until the end of 4 January 2027 (UK time is UTC in winter). */
export const QUIET_FORTNIGHT_ENDS = Date.UTC(2027, 0, 5);
const QUIET_FORTNIGHT_LINE = "Over Christmas and New Year, from 21 December to 4 January, we're holding set-up slots, so you can be ready for January. Say which days suit you when you reply.";

export function welcomeEmail(step: 1 | 2 | 3, to: string, unsubscribeUrl: string, now: Date = new Date()): OutgoingEmail {
  const series: Record<1 | 2 | 3, { subject: string; blocks: Block[] }> = {
    1: {
      subject: "Welcome to HeyWorkBot",
      blocks: [
        { p: "Hello," },
        { p: "Thanks for signing up. You're on the list for your free trial of HeyWorkBot." },
        { p: "We set every business up personally, so here's what happens next:" },
        { list: [
          "Reply to this email with a couple of days and times that suit you for a short set-up call.",
          "On the call, we'll connect where your enquiries come in and show WorkBot how you like to reply.",
          "Your 2 weeks free start once you're set up, for up to 20 enquiries. No card needed.",
        ] },
        ...(now.getTime() < QUIET_FORTNIGHT_ENDS ? [{ p: QUIET_FORTNIGHT_LINE }] : []),
        { p: "Any questions before then, just reply. A real person reads every email." },
        { p: SIGN_OFF },
      ],
    },
    2: {
      subject: "Shall we get you set up?",
      blocks: [
        { p: "Hello again," },
        { p: "Just checking you saw our last email. Getting set up takes one short call: reply with a day and time that suits you, and we'll do the rest." },
        { p: "If you'd like to get ahead, these are handy to have ready:" },
        { list: [
          "The questions customers ask you most, and how you usually answer them.",
          "Your prices as rough ranges, and what makes a job cost more or less.",
          "Where your enquiries come in: email, WhatsApp, Facebook, Checkatrade and so on.",
        ] },
        { p: "Rough notes are fine. We'll shape them with you on the call." },
        { p: SIGN_OFF },
      ],
    },
    3: {
      subject: "What WorkBot does for you",
      blocks: [
        { p: "Hello," },
        { p: "A quick note on what you get once you're set up." },
        { list: [
          "WorkBot answers customer enquiries the way you would, in your words and following your rules.",
          "Nothing goes out without your OK. WorkBot drafts each reply and you approve it with one tap.",
          "It checks in with you when it counts, and leaves the tricky ones to you.",
          "Every step is written down, so you can always see what was said and why.",
        ] },
        { p: "Your free trial is waiting whenever you are. Reply to this email to book your set-up call." },
        { p: SIGN_OFF },
      ],
    },
  };
  const e = series[step];
  const { text, html } = render(e.blocks, WHY, unsubscribeUrl);
  return {
    to, subject: e.subject, text, html,
    headers: { "List-Unsubscribe": `<${unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}
