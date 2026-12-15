// Guides on the HeyWorkBot blog: practical answers to questions small UK service businesses ask, written so a person
// (or an AI assistant asked the same question) gets a straight answer first. No invented statistics, quotes or
// customer stories. Keep anything about HeyWorkBot true to the product; prices are set by the owner.

import { TRADES_POSTS } from "./posts-trades";
import { SERVICES_POSTS } from "./posts-services";

export type Block =
  | { p: string }
  | { h2: string }
  | { h3: string }
  | { faq: { q: string; a: string }[] }   // rendered as "Questions people ask", with FAQPage structured data
  | { list: string[] }
  | { steps: { title: string; body: string }[] }
  | { note: string };

export interface Post {
  slug: string;
  title: string;
  description: string;        // one or two sentences: the answer in brief
  published: string;          // YYYY-MM-DD
  updated?: string;           // YYYY-MM-DD, when the guide was last changed
  readMinutes: number;
  keyPoints: string[];
  body: Block[];
  sources?: { label: string; url: string }[];   // pages the figures in the guide come from
}

export const POSTS: Post[] = [
  ...TRADES_POSTS,
  ...SERVICES_POSTS,
  {
    slug: "ai-for-tradespeople-uk",
    title: "AI for tradespeople: what it can (and shouldn't) do for a UK trade business",
    description:
      "A plain guide for plumbers, electricians, builders and other trades: where AI genuinely saves time (first replies, chasing quotes, booking visits), where it shouldn't be trusted (fixed prices, emergencies), and how to start safely.",
    published: "2026-12-08",
    readMinutes: 6,
    keyPoints: [
      "The best first use of AI in a trade business is the first reply to an enquiry, not the quote.",
      "Give it your areas, rates as ranges and the details you need (photos, sizes, postcode); it can then ask for them every time.",
      "Never let it send fixed prices, promise dates or answer emergencies and complaints.",
      "Keep approving every reply until you trust it; most good tools let you decide kind by kind.",
      "Chasing quotes and asking for reviews are where small trades lose the most work, and where AI helps most.",
    ],
    body: [
      { p: "Most of the AI talk aimed at trades is either hype or fear. The truth is in between: AI is very good at the routine writing that eats your evenings, and bad at anything that needs your judgement on site. Used for the first, it can win you work you'd otherwise lose." },
      { h2: "Where AI helps a trade business" },
      { steps: [
        { title: "First replies to enquiries", body: "Thanking the customer, confirming you cover their area and asking for photos and a rough size. Fast, polite, and the same quality at 7am or 10pm." },
        { title: "Answering the common questions", body: "Areas, rough prices, how soon you can start, whether you do small jobs, insurance. Write the answers once; AI uses them every time." },
        { title: "Booking visits", body: "Offering real free times from your calendar, so there's no back-and-forth and nothing is double-booked." },
        { title: "Chasing quotes", body: "One friendly nudge a few days after a quote goes quiet. It's the follow-up most of us forget." },
        { title: "Asking for reviews", body: "A thank-you with your review link once the job is done." },
      ] },
      { h2: "Where it shouldn't be trusted" },
      { list: ["Fixed prices. Ranges are fine; the final quote should come from you after you've seen the job.", "Promising dates you haven't checked.", "Emergencies such as leaks, gas smells or no heating for a vulnerable customer. These need you, now.", "Complaints and disputes.", "Anything about safety or regulations on a specific job."] },
      { h2: "How to start without the risk" },
      { p: "Start with one channel, usually the one that brings the most enquiries (often WhatsApp or your website form). Write down your areas, your rates as ranges and the five questions you always ask. Let the AI draft replies, and read every one before it goes for the first few weeks. Once a kind of reply is always right, you can let that kind go on its own, with spot checks." },
      { h2: "What about customer data?" },
      { p: "Under UK GDPR you're responsible for your customers' details. Choose a tool that stores data in the UK, keeps phone numbers and addresses away from the AI where it can, and lets you export or delete one person's data if they ask." },
      { h2: "How HeyWorkBot helps" },
      { p: "HeyWorkBot answers enquiries from WhatsApp, email, your website, Facebook and Checkatrade in your words, books visits into your calendar and chases quotes, and you approve every reply. See how it would work for a plumber on our page for trades and home services, or try it free for 2 weeks." },
    ],
  },
  {
    slug: "ai-for-physios-and-therapists",
    title: "Using AI for bookings in a private practice: a guide for physios, therapists and practitioners",
    description:
      "How physiotherapists, osteopaths, dietitians, counsellors and other practitioners can use AI to answer booking enquiries safely: what to automate, what must stay with you, and how to handle health information under UK GDPR.",
    published: "2026-12-08",
    readMinutes: 7,
    keyPoints: [
      "AI is useful for the admin around bookings: explaining services, prices and availability.",
      "It must never give clinical advice, interpret symptoms or comment on medication.",
      "Health information is special category data under UK GDPR: minimise what the AI sees and what is stored.",
      "Keep a human check on every reply at first, and make sure clinical questions are always handed to you.",
      "Choose a tool that works with your practice diary (such as Cliniko or Halaxy) so nothing is double-booked.",
    ],
    body: [
      { p: "If you see clients all day, enquiries pile up between sessions. Many are simple: what does an initial assessment involve, how much is it, have you got anything on Thursday? These are exactly the messages AI can help with, as long as clinical questions stay with you." },
      { h2: "What AI can safely handle" },
      { list: ["Explaining your services and what to expect at a first appointment.", "Prices, cancellation policy, location and parking.", "Offering free times from your diary and confirming bookings.", "Following up people who asked about an appointment but didn't book.", "Reminders and simple admin questions."] },
      { h2: "What must stay with you" },
      { list: ["Anything that describes symptoms and asks what's wrong.", "Whether treatment is suitable for someone's condition.", "Medication, test results or referrals.", "Safeguarding concerns and anything urgent.", "Complaints."] },
      { p: "A good system doesn't just avoid answering these; it recognises them and tells you straight away, so the client isn't left waiting." },
      { h2: "Health data and UK GDPR" },
      { p: "Information about someone's health is special category data. You need a lawful basis to process it, and you should collect and keep no more than you need. In practice, that means choosing a tool that:" },
      { list: ["Stores messages and contacts in the UK.", "Masks identifiers such as NHS numbers before the AI sees a message, and doesn't store them.", "Keeps a record of what was sent and who approved it.", "Lets you export or erase one person's data when they ask.", "Tells you which AI provider is used, so you can list it in your privacy notice."] },
      { h2: "A safe way to start" },
      { steps: [
        { title: "Write down the basics", body: "Services, prices, what an initial appointment involves, your cancellation policy and the questions you ask new clients." },
        { title: "Connect one channel and your diary", body: "Usually your practice email or website form, plus your calendar, Cliniko or Halaxy." },
        { title: "Approve every reply", body: "For the first few weeks, read every draft. Check clinical questions are being handed to you." },
        { title: "Then decide what can go on its own", body: "Simple replies you always send as written can go automatically, with spot checks." },
      ] },
      { h2: "How HeyWorkBot helps" },
      { p: "HeyWorkBot answers new client enquiries in your words, offers times from your diary or Cliniko or Halaxy, and hands every clinical question to you. Messages and contacts are stored in London and NHS numbers are never stored. See how it would work for a physio on our page for health practitioners, or try it free for 2 weeks." },
    ],
  },
  {
    slug: "ai-for-salons-and-beauty",
    title: "How salons and beauty businesses can use AI to answer DMs and fill the diary",
    description:
      "A practical guide for hair salons, barbers, beauty therapists and nail and lash techs: using AI to answer Instagram, Facebook and WhatsApp messages, share prices and offer appointments, while keeping your own voice and your safety rules.",
    published: "2026-12-08",
    readMinutes: 5,
    keyPoints: [
      "Most salon enquiries are price and availability questions: ideal for an AI assistant to draft.",
      "Put Instagram, Facebook and WhatsApp messages in one place so nothing is missed.",
      "Give it your price list, patch-test and deposit rules, and how you like to sound.",
      "Reactions, complaints and refund questions should always come to you.",
      "A thank-you with your review link after each appointment builds reviews steadily.",
    ],
    body: [
      { p: "Clients message when it suits them: late at night, on Instagram, while you're mid-colour. A quick, friendly answer often decides whether they book with you or the salon down the road. AI can draft those answers for you to approve between clients." },
      { h2: "The messages AI handles well" },
      { list: ["\"How much is a full set / balayage / skin fade?\"", "\"Have you got anything Saturday?\"", "\"Do I need a patch test?\"", "\"Where are you and is there parking?\"", "\"Can I move my appointment?\""] },
      { h2: "Set it up with your rules" },
      { p: "The quality of the replies depends on what you tell it. Write down your price list (with \"from\" prices where it depends), your patch-test rule, your deposit and cancellation policy, and a few examples of how you talk to clients. Emojis or not, first names or not: it should sound like you." },
      { h2: "Keep these for yourself" },
      { list: ["Reactions or problems after a treatment.", "Complaints and refund requests.", "Medical questions, such as whether a treatment is safe during pregnancy.", "Anything that bends your safety rules."] },
      { h2: "Reviews without the awkwardness" },
      { p: "A short thank-you the day after an appointment, with your review link, is the easiest way to build reviews. AI can draft it for each client, and you can let it go automatically once you're happy with the wording." },
      { h2: "How HeyWorkBot helps" },
      { p: "HeyWorkBot puts Instagram, Facebook, WhatsApp and email into one inbox, answers in your tone from your price list and rules, offers free appointments from your calendar or Calendly, and leaves complaints to you. See how it would work for a salon on our page for beauty businesses, or try it free for 2 weeks." },
    ],
  },
  {
    slug: "ai-for-accountants-and-consultants",
    title: "AI for small professional firms: answering new enquiries without giving advice",
    description:
      "For accountants, bookkeepers, solicitors, consultants and other small professional firms: how to use AI to reply to new enquiries quickly, gather the details you need and book introductory calls, while every piece of advice still comes from you.",
    published: "2026-12-08",
    readMinutes: 6,
    keyPoints: [
      "New enquiries are often lost in busy weeks simply because nobody replies for days.",
      "AI can explain your services and process, gather the facts you need and book an intro call.",
      "It must never give legal, tax, financial or professional advice; those questions go to you.",
      "Check your professional body's guidance and your client confidentiality duties before connecting anything.",
      "Keep a record of every message and approval; it protects you if something is disputed.",
    ],
    body: [
      { p: "In a small firm, new business usually arrives by email or website form at the worst time: year-end, a deadline, a day of meetings. A same-day reply makes a good first impression; a reply next week often doesn't get one." },
      { h2: "What AI can do for a professional firm" },
      { list: ["Acknowledge new enquiries the same day and explain how you work.", "Ask the questions you need before quoting: size of business, current software, deadlines.", "Offer times for an introductory call from your calendar or Calendly.", "Follow up proposals that go quiet, once and politely.", "Answer practical questions: fees structure, location, how onboarding works."] },
      { h2: "What it must not do" },
      { p: "Clients will ask advice questions in their first message (\"can I claim this?\", \"do I need probate?\"). An AI assistant should recognise these and hand them to you, never attempt an answer. Advice carries professional responsibility, and that stays with a qualified person." },
      { h2: "Confidentiality and data" },
      { p: "Before connecting your inbox to any tool, check your professional body's guidance on technology and confidentiality. Look for UK data storage, a clear record of what was sent and who approved it, and controls so the AI sees no more than it needs. Under UK GDPR you remain responsible for client data." },
      { h2: "A sensible way to start" },
      { steps: [
        { title: "Start with new enquiries only", body: "Leave existing client correspondence alone at first. New enquiries are where speed matters most." },
        { title: "Write your intake questions", body: "The five or six things you always need to know before a call or a quote." },
        { title: "Approve every reply", body: "Read each draft until you're confident it stays within your rules." },
      ] },
      { h2: "How HeyWorkBot helps" },
      { p: "HeyWorkBot answers new enquiries from email and your website, gathers your intake details, books intro calls and passes anything needing your judgement to you. See how it would work for a bookkeeper on our page for professional services, or try it free for 2 weeks." },
    ],
  },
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
      { p: "HeyWorkBot reads enquiries from email, WhatsApp, your website and lead sites, writes a reply in your tone from your prices and rules, and waits for your OK. It can offer real free times from your calendar and chase quotes that go quiet. Complaints and anything unusual come straight to you. Try it for 2 weeks for free." },
    ],
  },
  {
    slug: "ai-receptionist-vs-chatbot-vs-virtual-assistant",
    title: "AI receptionist, chatbot or virtual assistant: which does a sole trader need?",
    description:
      "The differences between a website chatbot, a phone answering service, a virtual assistant and an AI front office, what each suits, and the questions to ask before you choose one for a small UK business.",
    published: "2026-12-07",
    updated: "2026-12-10",
    readMinutes: 7,
    keyPoints: [
      "A website chatbot answers visitors on your site, usually from a script. It doesn't see your WhatsApp or email.",
      "A phone answering service picks up your calls, but usually not your messages, and doesn't know your prices or how you talk.",
      "A human virtual assistant can handle anything, but costs more per hour and isn't there evenings and weekends unless you pay for it.",
      "An AI front office works across your channels, writes in your voice and checks your diary, with you approving replies.",
      "Whatever you choose, check: which channels it covers, whether you approve replies, where data is stored, and what it does with complaints.",
    ],
    body: [
      { p: "\"Get a chatbot\" is common advice for a busy small business, but the word covers very different things. If most of your enquiries arrive by WhatsApp, email or a directory, a chatbot on your website may not touch them at all. Here's how the options compare." },
      { h2: "Website chatbot" },
      { p: "A box on your website that answers visitors' questions, usually from a set of rules or your FAQ page, and sometimes collects their details." },
      { list: ["Good for: busy websites where the same questions come up and visitors want an instant answer.", "Limits: only works on your site; can't see messages on WhatsApp, email or Checkatrade; often can't check your real availability; can feel robotic."] },
      { h2: "Phone answering service" },
      { p: "A team of people who answer your business calls in your name, take details and pass them on, or book appointments into your diary if you give them access." },
      { list: ["Good for: businesses where most customers still ring, and calls that need a person straight away.", "Limits: usually covers calls only, not WhatsApp, email or lead sites; the person answering doesn't know your prices, regulars or way of talking; you still have to reply to the details they pass on."] },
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
      { h2: "Which one suits you?" },
      { p: "Look at where last month's enquiries came from. If most were phone calls, an answering service or simply better call back slots may be enough. If most were messages across WhatsApp, email, your website and lead sites, an AI front office covers more of them for less. If your admin is varied and needs judgement, a virtual assistant for a few hours a week may be worth it. Many small businesses combine two: for example, a booking page for simple appointments and an assistant for everything else." },
      { h2: "Where HeyWorkBot fits" },
      { p: "HeyWorkBot is an AI front office for sole traders and small teams. It covers email, WhatsApp, website forms, lead sites and social messages; you approve replies; complaints come to you; messages and contacts are stored in London; and every step is in an audit trail you can export. It doesn't answer phone calls yet: when a reply should be a call, it tells you who to ring and what to say." },
      { p: "Trial for 2 weeks for free." },
      { faq: [
        { q: "What's the difference between an AI receptionist and a virtual assistant?", a: "An AI receptionist or front office is software that answers enquiries in writing, at any time, from your prices and rules. A virtual assistant is a person, usually paid by the hour, who can handle more varied admin but isn't available around the clock unless you pay for it." },
        { q: "How much does a virtual receptionist cost in the UK?", a: "Prices vary a lot by type. Answering services usually charge per month or per call, virtual assistants per hour, and AI tools a monthly fee. Compare what each one covers, especially which channels, rather than the headline price." },
        { q: "Can AI answer phone calls for my business?", a: "Some AI tools answer calls, and others work in writing across messages and email. Check which channels matter most to your customers before you choose." },
        { q: "Can I try before committing?", a: "Look for a free trial with no card needed, so you can see real replies to your own enquiries before you pay anything." },
      ] },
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
