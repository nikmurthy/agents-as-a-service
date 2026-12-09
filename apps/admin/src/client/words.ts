// Words the client pages share, in the owner's language.

export const FROM: Record<string, string> = { whatsapp: "WhatsApp", email: "Email", web_form: "Website form", checkatrade: "Checkatrade", checkatrade_message: "Checkatrade", sms: "Text", phone: "Phone", facebook: "Messenger", instagram: "Instagram", google_review: "Google review" };
export const BY: Record<string, string> = { whatsapp: "WhatsApp", email: "email", checkatrade_message: "Checkatrade (you paste it in)", sms: "text (you send it)", phone: "phone (you call)", facebook: "Messenger", instagram: "Instagram", google_review: "Google review" };
export const KIND: Record<string, string> = {
  answer_question: "Enquiry", offer_times: "Offering times", confirm_booking: "Booking", quote_followup: "Quote follow-up", feedback_request: "Feedback",
};
/** Who wrote something that was sent. */
export const WROTE: Record<string, string> = { agent: "Written by WorkBot", agent_edited: "WorkBot's draft, edited by a person", human: "Written by a person", auto: "Sent automatically by WorkBot" };
export const WROTE_SHORT: Record<string, string> = { agent: "As written", agent_edited: "Edited", human: "Own words", auto: "Automatic" };
export const WHO: Record<string, string> = { you: "You", assistant: "WorkBot", customer: "Customer", platform: "HeyWorkBot" };

/** "07:42" in the business's own clock. */
export const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
/** "Thursday 27 November" */
export const dayName = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
/** "Today", "Yesterday" or the day's name. */
export function dayLabel(iso: string) {
  const d = new Date(iso), now = new Date();
  const days = Math.round((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : dayName(iso);
}
export const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
/** A short job number from a conversation id, for people to quote: "#3F2A9C". */
export const jobNo = (id: string) => `#${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
export const firstName = (name?: string | null) => (name ?? "").trim().split(/\s+/)[0] || "Customer";

/** Lets the person save what they're looking at, made in the browser: nothing is sent anywhere. */
export function download(name: string, text: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
