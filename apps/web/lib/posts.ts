// Guides on the HeyWorkBot blog: practical answers to questions small UK service businesses ask, written so a person
// (or an AI assistant asked the same question) gets a straight answer first. No invented statistics, quotes or
// customer stories. Keep anything about HeyWorkBot true to the product; prices are set by the owner.

export type Block =
  | { p: string }
  | { h2: string }
  | { list: string[] }
  | { steps: { title: string; body: string }[] }
  | { note: string };

export interface Post {
  slug: string;
  title: string;
  description: string;        // one or two sentences: the answer in brief
  published: string;          // YYYY-MM-DD
  readMinutes: number;
  keyPoints: string[];
  body: Block[];
}

export const POSTS: Post[] = [
  {
    slug: "answer-customer-enquiries-while-on-a-job",
    title: "How to answer customer enquiries while you're on a job",
    description:
      "A practical system for UK tradespeople and sole traders to reply quickly to WhatsApp, email and website enquiries without stopping work: what to say first, what to template, and what to hand off.",
    published: "2026-12-07",
    readMinutes: 6,
    keyPoints: [
      "Speed matters most for the first reply. A short, honest acknowledgement beats a perfect quote three days later.",
      "Write down your answers to the ten questions you get most, and your prices as ranges.",
      "Ask for the details you need to quote (photos, rough sizes, postcode) in the first reply, not the third.",
      "Set two or three short slots a day for replies instead of answering between every task.",
      "An assistant can draft replies in your voice for you to approve, so customers hear back while you keep working.",
    ],
    body: [
      { p: "If you work with your hands, enquiries arrive at the worst moment: up a ladder, under a sink, halfway through a client session. By the time you reply that evening, some people have already booked someone else. You don't need to answer instantly. You need a system that gets a useful first reply out quickly and keeps the conversation moving." },
      { h2: "1. Make the first reply short and useful" },
      { p: "The first reply has one job: show the customer they've been heard, and ask for what you need next. It doesn't need a price yet. For example:" },
      { note: "\"Hi Sarah, thanks for getting in touch. I can help with that. Could you send a couple of photos of the room and a rough size? I'll come back to you with a price range by tomorrow. Mark\"" },
      { p: "That reply takes thirty seconds, sets an expectation and moves the job forward. Most customers are happy to wait for a price once they know you're on it." },
      { h2: "2. Write down your ten most common answers" },
      { p: "Most enquiries ask the same things: do you cover my area, how much roughly, how soon can you start, do you do small jobs, are you insured. Write your answer to each once, in your own words, and keep it in your phone's notes or as WhatsApp Business quick replies." },
      { p: "Give prices as honest ranges with what changes them (\"most bathrooms are £x to £y, depending on tiling and whether the suite is moving\"). Ranges answer the real question, which is \"can I afford you?\", without tying you to a figure before you've seen the job." },
      { h2: "3. Ask for everything you need in one go" },
      { p: "Back-and-forth is what eats your evening. Decide what you need to give a price or book a visit, and ask for all of it in the first reply:" },
      { list: ["Photos or a short video", "Rough measurements", "Postcode (to check you cover it and plan travel)", "When they'd like the work done", "The best way and time to reach them"] },
      { h2: "4. Reply in slots, not all day" },
      { p: "Pick two or three moments in the day for messages, such as before you start, lunchtime and the end of the day. Turn notifications off in between. You'll reply faster overall, because each slot clears everything waiting rather than half-answering one message at a time." },
      { h2: "5. Keep one list of who's waiting" },
      { p: "Enquiries arrive on WhatsApp, email, your website form and directories like Checkatrade. Whatever tool you use, keep one list: who asked, what they want, what you've sent and what happens next. A quote that's never followed up is the most common way small businesses lose work they'd already won." },
      { h2: "6. Hand the routine replies to an assistant" },
      { p: "Once your answers, prices and rules are written down, routine replies don't need you to type them. A human or AI assistant can draft them in your style, and you check and send. The safe way to do this is to keep approval in your hands at first, and only let replies go automatically once you've seen enough of them to trust them." },
      { h2: "How HeyWorkBot helps" },
      { p: "HeyWorkBot reads enquiries from email, WhatsApp, your website and lead sites, writes a reply in your tone from your prices and rules, and waits for your OK. It can offer real free times from your calendar and chase quotes that go quiet. Complaints and anything unusual come straight to you. Plans start at £49 a month plus VAT, and your first 5 enquiries are free." },
    ],
  },
  {
    slug: "ai-receptionist-vs-chatbot-vs-virtual-assistant",
    title: "AI receptionist, chatbot or virtual assistant: which does a sole trader need?",
    description:
      "The differences between a website chatbot, a virtual assistant and an AI front office, what each costs and suits, and the questions to ask before you choose one for a small UK business.",
    published: "2026-12-07",
    readMinutes: 5,
    keyPoints: [
      "A website chatbot answers visitors on your site, usually from a script. It doesn't see your WhatsApp or email.",
      "A human virtual assistant can handle anything, but costs more per hour and isn't there evenings and weekends unless you pay for it.",
      "An AI front office works across your channels, writes in your voice and checks your diary, with you approving replies.",
      "Whatever you choose, check: which channels it covers, whether you approve replies, where data is stored, and what it does with complaints.",
    ],
    body: [
      { p: "\"Get a chatbot\" is common advice for a busy small business, but the word covers very different things. If most of your enquiries arrive by WhatsApp, email or a directory, a chatbot on your website may not touch them at all. Here's how the options compare." },
      { h2: "Website chatbot" },
      { p: "A box on your website that answers visitors' questions, usually from a set of rules or your FAQ page, and sometimes collects their details." },
      { list: ["Good for: busy websites where the same questions come up and visitors want an instant answer.", "Limits: only works on your site; can't see messages on WhatsApp, email or Checkatrade; often can't check your real availability; can feel robotic."] },
      { h2: "Virtual assistant (a person)" },
      { p: "A freelance assistant who works remotely, often paid by the hour, answering messages and managing your diary." },
      { list: ["Good for: complicated, varied admin and anything that needs a human judgement call.", "Limits: hourly costs add up; cover outside their hours costs extra; they need training in how you talk and price; handing over logins needs care."] },
      { h2: "AI front office" },
      { p: "Software that works across the places customers actually contact you, writes replies in your style from your prices and rules, offers times from your calendar and follows up. The better ones keep you in the loop: you approve replies, and anything tricky comes to you." },
      { list: ["Good for: sole traders and small teams with a steady flow of similar enquiries across several channels.", "Limits: needs your prices and rules written down; shouldn't handle complaints or sensitive questions alone; check carefully where it stores data."] },
      { h2: "Questions to ask before you choose" },
      { steps: [
        { title: "Which channels does it cover?", body: "List where your enquiries came from last month. The tool should cover most of them, not just your website." },
        { title: "Do I approve replies?", body: "At the start you want to see every reply before it goes. Look for a tool that lets you decide, kind by kind, what may go automatically." },
        { title: "What happens with complaints and emergencies?", body: "They should come to you, not get an automatic answer." },
        { title: "Where is my customers' data, and who sees it?", body: "Under UK GDPR you're responsible for your customers' data. Ask where it's stored, which AI provider is used, and whether you can export or delete one person's data." },
        { title: "Can I see what it did?", body: "A record of every step (what arrived, what was sent, who approved it) protects you if a customer disputes something." },
        { title: "What does it really cost?", body: "Check what's included: AI usage, channels, extra messages, and whether you need your own AI account." },
      ] },
      { h2: "Where HeyWorkBot fits" },
      { p: "HeyWorkBot is an AI front office for sole traders and small teams. It covers email, WhatsApp, website forms, lead sites and social messages; you approve replies; complaints come to you; data is stored in London; and every step is in an audit trail you can export. Starter is £49 a month plus VAT for up to 40 enquiries." },
    ],
  },
  {
    slug: "whatsapp-business-24-hour-rule",
    title: "WhatsApp for your small business: the 24-hour rule explained",
    description:
      "What the WhatsApp 24-hour customer service window means for small businesses, why late replies sometimes can't be sent, and how to stay on top of WhatsApp enquiries without living on your phone.",
    published: "2026-12-07",
    readMinutes: 5,
    keyPoints: [
      "In the WhatsApp Business app, you can message customers as you normally would.",
      "Tools that send through Meta's WhatsApp Business Platform (the API) can send a free-form reply only within 24 hours of the customer's last message.",
      "After 24 hours, only pre-approved template messages can be sent, until the customer writes again.",
      "So the first reply matters: answer within the day, and ask a question that invites a reply.",
    ],
    body: [
      { p: "WhatsApp is how many UK customers now contact a tradesperson, salon or practitioner. If you use the WhatsApp Business app on your phone, you can reply whenever you like. But if you use any software to help (a shared inbox, a booking system or an AI assistant), it almost certainly sends through Meta's WhatsApp Business Platform, and that has a rule worth understanding." },
      { h2: "What the 24-hour window is" },
      { p: "When a customer messages your business, a 24-hour \"customer service window\" opens. Inside it, software can send any normal reply. Each new message from the customer restarts the clock." },
      { p: "Once 24 hours pass without the customer writing, software can only send a template: a message written in advance and approved by Meta, such as an appointment reminder. A normal, free-form reply has to wait until the customer messages again." },
      { h2: "Why it matters for a small business" },
      { list: [
        "A reply drafted on Monday evening to a Sunday-morning enquiry may not send at all through software.",
        "Following up a quote by WhatsApp a week later needs a template, or a message from your phone.",
        "It's another reason the first reply should be fast, even if it's short.",
      ] },
      { h2: "How to work with it" },
      { steps: [
        { title: "Reply within the day", body: "Even a short \"thanks, I'll get you a price tomorrow\" keeps the conversation inside the window when the customer answers." },
        { title: "End with a question", body: "\"Could you send a photo?\" or \"Does Tuesday or Thursday suit?\" invites a reply, which reopens the window for your next message." },
        { title: "Use another route for late follow-ups", body: "If the window has closed, follow up by email, or send it yourself from the WhatsApp Business app." },
        { title: "Keep personal and work chats apart", body: "If your work number is also your personal one, make sure any tool you connect leaves friends and family alone." },
      ] },
      { h2: "Can I keep using the WhatsApp Business app?", },
      { p: "Yes. Meta lets a business connect the number it already uses in the WhatsApp Business app to approved software, and keep using the app alongside it (Meta calls this coexistence). Messages and replies appear in both places." },
      { h2: "How HeyWorkBot handles it" },
      { p: "HeyWorkBot connects to the number you already use in the WhatsApp Business app. It writes replies inside the 24-hour window for your OK. If the window has closed, it switches to email, or gives you the wording to send yourself. People saved in your phone are left alone unless they're already customers, and if you reply to someone yourself, the draft it had ready is dropped." },
      { note: "Meta's rules change from time to time. Check Meta's own WhatsApp Business documentation for the current details." },
    ],
  },
  {
    slug: "follow-up-quotes-without-being-pushy",
    title: "How to follow up a quote without being pushy",
    description:
      "A simple, polite quote follow-up routine for small service businesses: when to chase, what to say, how many times, and when to stop. Includes wording you can adapt.",
    published: "2026-12-07",
    readMinutes: 4,
    keyPoints: [
      "Many quotes go quiet because the customer is busy, not because they've said no.",
      "One friendly follow-up a few days after the quote, and one more about a week later, is enough for most jobs.",
      "Make it easy to say yes, ask a question, or say no.",
      "Stop after two follow-ups, and always respect a request not to be contacted.",
    ],
    body: [
      { p: "You've visited, measured up and sent the quote. Then nothing. It's tempting to assume they've gone elsewhere and move on, but customers often just haven't got round to it. A polite follow-up wins back work you've already spent time on." },
      { h2: "When to follow up" },
      { list: ["First follow-up: three to five days after sending the quote.", "Second follow-up: about a week after that.", "Then stop, unless they reply."] },
      { h2: "What to say" },
      { p: "Keep it short, friendly and about them. Offer an easy next step. For example:" },
      { note: "\"Hi James, just checking the quote for the kitchen floor came through OK. Happy to answer any questions, or I can pencil in a date if you'd like to go ahead. Mark\"" },
      { p: "And for the second:" },
      { note: "\"Hi James, I've got some space in the week of the 14th if you'd still like the floor done. No worries if you've decided not to go ahead, just let me know and I won't chase again. Mark\"" },
      { h2: "What not to do" },
      { list: ["Don't apply pressure (\"price only valid today\") unless it's genuinely true.", "Don't follow up more than twice without a reply.", "Don't message people who've asked you not to.", "Don't add them to a marketing list without their consent. Following up their own quote request isn't marketing, but a newsletter is."] },
      { h2: "Make it a habit, not a memory test" },
      { p: "The hard part isn't the wording, it's remembering. Keep a list of quotes sent with the date, and check it at the same time each week. Or use a tool that does it for you." },
      { h2: "How HeyWorkBot helps" },
      { p: "When you mark a quote as sent, HeyWorkBot drafts one polite follow-up in your tone if the customer goes quiet for the number of days you choose, and waits for your OK. It never chases someone who has asked not to be contacted." },
    ],
  },
  {
    slug: "uk-gdpr-ai-small-business-checklist",
    title: "Letting AI answer your customers: a UK GDPR checklist for small businesses",
    description:
      "What a UK sole trader or small business should check before using an AI tool to read and answer customer messages: data location, AI providers, consent, transparency, retention and customers' rights.",
    published: "2026-12-07",
    readMinutes: 6,
    keyPoints: [
      "You're responsible for your customers' data, even when a tool handles it for you.",
      "Know where messages are stored and which AI provider processes them, including any transfer outside the UK.",
      "Replying to someone who contacted you is normally fine; sending them marketing needs more care under PECR.",
      "Be open that you use an assistant, keep data only as long as you need it, and be able to export or erase one person's data.",
      "Health information needs extra care. Practitioners should check their professional body's guidance too.",
    ],
    body: [
      { p: "AI tools can now read your enquiries and draft replies. That's a real time-saver, but it also means customer messages, names and phone numbers pass through someone else's systems. Under UK GDPR you're still responsible for that data. Here's a practical checklist. It isn't legal advice; for that, see the ICO's guidance or a solicitor." },
      { h2: "1. Where is the data stored?" },
      { p: "Ask where messages, contacts and logs are kept. Storage in the UK keeps things simple. If anything is processed abroad (many AI providers run in the US), the supplier should explain the safeguards that make the transfer lawful." },
      { h2: "2. Which AI provider is used, and do they train on your data?" },
      { p: "The tool's supplier should name the AI provider, and confirm whether your customers' messages are used to train AI models. For most business tools they shouldn't be." },
      { h2: "3. What does the AI actually see?" },
      { p: "Good tools send the AI only what it needs. For example, removing email addresses and phone numbers before a message is analysed, and keeping contact details in the tool's own database." },
      { h2: "4. Is there a contract?" },
      { p: "If a supplier processes personal data for you, UK GDPR requires a written agreement (a data processing agreement) setting out what they may do with it. Ask for it." },
      { h2: "5. Replies versus marketing" },
      { p: "Replying to someone who asked you a question is a normal part of doing business. Sending marketing (offers, newsletters) by email or text is covered by PECR. For individuals and sole traders, that generally needs their consent, or the \"soft opt-in\" for your own existing customers with a clear way to opt out. Keep the two separate, and keep a list of people who've asked not to be contacted." },
      { h2: "6. Be open about it" },
      { p: "Tell customers, in your privacy notice and if appropriate in your replies or signature, that you use software, including AI, to help manage enquiries. If your professional body or sector has rules about this, follow them." },
      { h2: "7. Keep it only as long as you need it" },
      { p: "Decide how long you keep message text, and check the tool deletes it after that. Shorter is better for sensitive information." },
      { h2: "8. Can you answer a request from a customer?" },
      { p: "People can ask for a copy of their data or for it to be deleted. Check you can find everything about one person, export it and erase it." },
      { h2: "9. Is there a record of what happened?" },
      { p: "An audit trail of what arrived, what was sent and who approved it helps you show what happened if a customer complains, or the ICO asks." },
      { h2: "10. Extra care for health information" },
      { p: "Health details are special category data. If you're a practitioner, make sure clinical questions come to you rather than getting an automatic answer, that health details aren't kept longer than needed, and that you've considered a data protection impact assessment (DPIA)." },
      { h2: "How HeyWorkBot approaches this" },
      { p: "HeyWorkBot stores messages, contacts and its audit trail in London. To write replies it uses Anthropic's Claude, which may process message text in the US under UK GDPR transfer safeguards and doesn't train on it. Email addresses and phone numbers are taken out before anything reaches the AI. Each business's data is kept apart, tokens are encrypted, message text is deleted after the period you set, and you can export or erase one person's data. Health questions always come to you." },
    ],
  },
];

export const postBySlug = (slug: string) => POSTS.find((p) => p.slug === slug);
