import type { OutgoingEmail } from "./integrations/email.js";

// The emails a website sign-up gets from hello@heyworkbot.com: the 6-digit code, then a short welcome series.
// Warm, plain UK English, no prices (they stay off the public side until a business is on its trial), no names.
// Each email is plain text plus a simple HTML version in the HeyWorkBot colours.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Block = { p: string } | { list: string[] } | { code: string };

function render(blocks: Block[], footer: string, unsubscribeUrl?: string): { text: string; html: string } {
  const text = blocks.map((b) => ("p" in b ? b.p : "list" in b ? b.list.map((x, i) => `${i + 1}. ${x}`).join("\n") : b.code)).join("\n\n")
    + `\n\n--\n${footer}${unsubscribeUrl ? `\nUnsubscribe: ${unsubscribeUrl}` : ""}\n`;
  const body = blocks.map((b) =>
    "p" in b ? `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:#3E4C48">${esc(b.p)}</p>`
    : "list" in b ? `<ol style="margin:0 0 16px;padding-left:22px;font-size:16px;line-height:1.55;color:#3E4C48">${b.list.map((x) => `<li style="margin:0 0 6px">${esc(x)}</li>`).join("")}</ol>`
    : `<p style="margin:4px 0 20px;font-family:'IBM Plex Mono',ui-monospace,Menlo,Consolas,monospace;font-size:32px;font-weight:600;letter-spacing:0.2em;color:#0F2A24">${esc(b.code)}</p>`).join("");
  const html = `<!doctype html><html lang="en-GB"><body style="margin:0;padding:0;background:#F4F6F3">
<div style="max-width:560px;margin:0 auto;padding:32px 20px;font-family:Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif">
<p style="margin:0 0 24px;font-size:22px;font-weight:700;letter-spacing:-0.03em"><span style="color:#0F2A24">HeyWork</span><span style="color:#1F7A5C">Bot</span></p>
<div style="background:#FFFFFF;border:1px solid #E1E6E2;border-radius:12px;padding:28px 24px">${body}</div>
<p style="margin:20px 4px 0;font-size:13px;line-height:1.5;color:#5A6662">${esc(footer)}${unsubscribeUrl ? ` <a href="${esc(unsubscribeUrl)}" style="color:#5A6662">Unsubscribe</a>` : ""}</p>
</div></body></html>`;
  return { text, html };
}

const SIGN_OFF = "The HeyWorkBot team";
const WHY = "You're getting this because you signed up for a free trial at heyworkbot.com.";

export function codeEmail(to: string, code: string): OutgoingEmail {
  const { text, html } = render([
    { p: "Here's your code to confirm your email and start your free trial of HeyWorkBot:" },
    { code },
    { p: "It works for 15 minutes. Type it into the page you signed up on." },
    { p: "If you didn't sign up at heyworkbot.com, you can ignore this email. Nothing happens unless the code is used." },
  ], "Sent from heyworkbot.com.");
  return { to, subject: `${code} is your HeyWorkBot code`, text, html };
}

/** The welcome series, in order: right away, about 2 days later, about 5 days later. */
export const WELCOME_DELAYS_DAYS = [0, 2, 5] as const;

export function welcomeEmail(step: 1 | 2 | 3, to: string, unsubscribeUrl: string): OutgoingEmail {
  const series: Record<1 | 2 | 3, { subject: string; blocks: Block[] }> = {
    1: {
      subject: "Welcome to HeyWorkBot",
      blocks: [
        { p: "Hello," },
        { p: "Thanks for confirming your email. You're signed up for your free trial of HeyWorkBot." },
        { p: "We set every business up personally, so here's what happens next:" },
        { list: [
          "Reply to this email with a couple of days and times that suit you for a short set-up call.",
          "On the call, we'll connect where your enquiries come in and show WorkBot how you like to reply.",
          "Your 2 weeks free start once you're set up, for up to 20 enquiries. No card needed.",
        ] },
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
