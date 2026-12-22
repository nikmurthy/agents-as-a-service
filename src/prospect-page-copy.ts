/**
 * HWB-014 and HWB-016: the approval promise and the data card on the private prospect page. The same wording is live on
 * /trust (apps/web/app/trust/page.tsx); test/prospect-page.test.ts checks every sentence below still appears there, so the two
 * cannot drift apart. No prices, stats, provider names, or claims about where data is stored.
 */
export const PROMISE_HEADING = "Nothing goes out without your OK";
export const PROMISE_CARDS: [string, string][] = [
  ["You approve every reply", "Each reply waits for you. If you later choose to let one kind go automatically, it still comes to you now and then as a spot check, and you're told each time."],
  ["The tricky ones come to you", "Complaints, anything it can't price, anything about health, and anything it isn't sure about are held for you, with the reason."],
  ["Everything is written down", "Every enquiry, draft and send is in a plain-English log: what was said, who wrote it and why."],
];
export const WRONG_HEADING = "If it gets something wrong";
export const WRONG_TEXT = "Because you approve each reply, nothing reaches a customer that you haven't seen. If you've chosen to let a kind of reply go automatically, you can turn that off, or pause HeyWorkBot altogether, whenever you like. And because everything is in the log, you can always see what it did and why, instead of taking our word for it.";
export const DATA_HEADING = "How your data is looked after";
export const DATA_POINTS: [string, string][] = [
  ["Your data stays yours alone.", "Each business's data is kept separate from every other business's, and connection passwords and tokens are stored encrypted."],
  ["Deleted when you say.", "Message text is deleted after a period you choose, and sooner for anything about health or a child. You can export or erase everything held about one person."],
  ["Not used to train AI.", "To write replies, the message text (without contact details) is sent to our AI provider, which may process it in the United States under UK GDPR safeguards. It doesn't use it to train its models."],
];
