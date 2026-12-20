// The email the team sends an owner once their business is created: a warm hello and the link to connect Gmail and Calendar.
// Drafted here, shown to the team to read and change, and only sent when they press Send.

export interface WelcomeDraft { subject: string; text: string }

export function welcomeDraft(o: { ownerName: string; businessName: string; link: string }): WelcomeDraft {
  const first = o.ownerName.trim().split(/\s+/)[0] || "there";
  return {
    subject: `Welcome to HeyWorkBot: let's get ${o.businessName} set up`,
    text: [
      `Hi ${first},`,
      `Congratulations, ${o.businessName} is ready to onboard onto HeyWorkBot.`,
      `The next step takes a couple of minutes. Use this link to connect your Gmail and Google Calendar, so WorkBot can see your enquiries and offer real free times for bookings:`,
      o.link,
      `The link works for 7 days. If it runs out, just reply and we'll send a new one.`,
      `You stay in charge from the start: nothing goes to a customer until you've approved it.`,
      `Any questions, reply to this email and we'll help.`,
      `HeyWorkBot\nhello@heyworkbot.com`,
    ].join("\n\n"),
  };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Plain text to simple HTML: paragraphs, line breaks, and web links made clickable. */
export function welcomeHtml(text: string): string {
  return text.split(/\n{2,}/).map((para) =>
    `<p>${esc(para).replace(/https:\/\/[^\s<]+/g, (u) => `<a href="${u}">${u}</a>`).replace(/\n/g, "<br>")}</p>`).join("");
}
