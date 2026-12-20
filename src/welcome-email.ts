// The email the team sends an owner once their business is created: a warm hello, the link to connect Gmail and Calendar,
// and an offer of a call. Drafted here, shown to the team to read and change, and only sent when they press Send.
//
// The draft is plain text with two small conveniences: [label](https://link) becomes a clickable link in the email
// (and "label: https://link" in the plain-text copy), and lines starting "• " become a list.
// The three call times are placeholders ([time 1] ...) that must be filled in before it can be sent.

export interface WelcomeDraft { subject: string; text: string }

export const PLACEHOLDER = /\[time \d\]/;

export function welcomeDraft(o: { ownerName: string; businessName: string; link: string }): WelcomeDraft {
  const first = o.ownerName.trim().split(/\s+/)[0] || "there";
  return {
    subject: `Welcome to HeyWorkBot: let's get ${o.businessName} set up`,
    text: [
      `Hi ${first},`,
      `Congratulations, you're in! ${o.businessName} is ready to be set up on HeyWorkBot.`,
      `The next step takes a couple of minutes. Connect your Gmail and Google Calendar so WorkBot can see your enquiries and offer real free times for bookings:`,
      `[Connect your Gmail and Google Calendar](${o.link})`,
      `The link works for 7 days. If it runs out, just reply and we'll send a new one.`,
      `Would you like to talk it through first? We'd be happy to do a quick call and show you around. Do any of these times suit you?`,
      `• [time 1]\n• [time 2]\n• [time 3]`,
      `If none of those work, reply with a time that does and we'll fit around you.`,
      `You stay in charge from the start: nothing goes to a customer until you've approved it. Your 2-week free trial starts once you're set up.`,
      `Any questions, just reply to this email.`,
      `HeyWorkBot\nhello@heyworkbot.com`,
    ].join("\n\n"),
  };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const LINK = /\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)/g;

/** The plain-text copy: links written out so they still work without HTML. */
export function welcomeText(draft: string): string {
  return draft.replace(LINK, (_m, label: string, url: string) => `${label}: ${url}`);
}

/** The HTML copy: paragraphs, bullet lists, clickable links (the connect link as a button) and any bare web address made clickable. */
export function welcomeHtml(draft: string): string {
  const inline = (raw: string) => {
    let out = ""; let last = 0;
    for (const m of raw.matchAll(LINK)) {
      out += bare(raw.slice(last, m.index));
      out += `<a href="${esc(m[2])}" style="display:inline-block;background:#1F7A5C;color:#ffffff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:8px">${esc(m[1])}</a>`;
      last = (m.index ?? 0) + m[0].length;
    }
    return out + bare(raw.slice(last));
  };
  const bare = (s: string) => esc(s).replace(/https:\/\/[^\s<]+/g, (u) => `<a href="${u}">${u}</a>`).replace(/\n/g, "<br>");
  return draft.split(/\n{2,}/).map((para) => {
    const lines = para.split("\n");
    if (lines.every((l) => l.startsWith("• "))) return `<ul>${lines.map((l) => `<li>${esc(l.slice(2))}</li>`).join("")}</ul>`;
    return `<p>${inline(para)}</p>`;
  }).join("");
}
