// One page per industry we serve (/for/<slug>): the problems owners in that trade have, how HeyWorkBot helps,
// and a worked example ("here's how it would work for a plumber"). The examples use made-up businesses and say so:
// no invented results, quotes or customers. Everything HeyWorkBot does here must be something it does today.

export interface Industry {
  slug: string;
  name: string;                 // "Trades and home services"
  short: string;                // "trades"
  who: string[];                // the kinds of business
  title: string;                // page <title>
  h1: string;
  description: string;          // meta description and intro
  problems: { title: string; body: string }[];
  helps: string[];
  example: {
    who: string;                // "Dan, a plumber who works on his own"
    role: string;               // "a plumber", for "Here's how it would work for a plumber"
    setUp: string;              // what he connected and told WorkBot
    day: { time: string; what: string }[];
    after: string;              // what it adds up to, without invented numbers
  };
  careful: string;              // what WorkBot never does in this industry
  connects: string[];           // names as in components/logos.ts, so each shows its logo where we have one
  faqs: { q: string; a: string }[];
  guide: string;                // blog post slug for this industry
}

export const INDUSTRIES: Industry[] = [
  {
    slug: "trades",
    name: "Trades and home services",
    short: "trades",
    who: ["Plumbers and heating engineers", "Electricians", "Builders and joiners", "Flooring fitters", "Painters and decorators", "Cleaners"],
    title: "AI assistant for plumbers, electricians and tradespeople",
    h1: "Answer every enquiry without putting the tools down.",
    description: "HeyWorkBot answers enquiries from WhatsApp, email, your website and Checkatrade in your words, asks for photos and postcodes, books visits into your calendar and chases quotes. You approve every reply.",
    problems: [
      { title: "Messages arrive while you're on a job", body: "You can't answer under a sink or up a ladder, and by the evening the customer has rung someone else." },
      { title: "The same questions, every day", body: "Do you cover my area? Roughly how much? When can you come? Typing the same answers takes hours a week." },
      { title: "Quotes go quiet", body: "You price a job, send it, and never hear back. Following up feels pushy, so it doesn't happen." },
    ],
    helps: [
      "Replies on the channel the enquiry came in on: WhatsApp, email, your website form or Facebook.",
      "Asks for photos, rough sizes and the postcode in the first reply, so you can price it.",
      "Gives honest price ranges from your own rates, never a fixed quote you haven't agreed.",
      "Offers real free times from your calendar and pencils them in while the customer decides.",
      "Sends one polite nudge on quotes that go quiet, and a feedback request when the job's done.",
      "Checkatrade leads wait for your yes before anything goes back.",
    ],
    example: {
      who: "Dan, a plumber who works on his own",
      role: "a plumber",
      setUp: "Dan connected his WhatsApp Business number, his Gmail and his Google Calendar, and told WorkBot the areas he covers, his day rate and typical prices for boiler services, leaks and bathroom fits.",
      day: [
        { time: "07:40", what: "A website enquiry about a dripping tap comes in. WorkBot drafts a reply asking for a photo and the postcode. Dan reads it over his coffee and taps Send." },
        { time: "10:15", what: "While Dan's on a job, a WhatsApp asks if he does bathroom refits in BS7. WorkBot checks BS7 is in his area, gives his usual price range and asks for photos. The draft waits for Dan." },
        { time: "12:30", what: "At lunch Dan approves both waiting replies in under a minute. The tap customer has sent a photo, so WorkBot offers two free slots from his calendar." },
        { time: "15:00", what: "The customer picks Thursday at 9. WorkBot books it in Dan's calendar and confirms." },
        { time: "17:30", what: "A quote Dan sent last week hasn't had a reply. WorkBot drafts a short, friendly nudge in his words for him to send." },
        { time: "18:10", what: "Someone writes that their boiler is leaking badly. WorkBot doesn't answer: it flags it to Dan straight away as urgent." },
      ],
      after: "Dan still decides every reply, but he's typing far less, customers hear back the same morning, and emergencies reach him first.",
    },
    careful: "WorkBot never gives a fixed price, promises a date you haven't got free, or answers emergencies and complaints. Those come to you.",
    connects: ["WhatsApp", "Gmail", "Outlook", "Google Calendar", "Your website", "Facebook", "Instagram", "Checkatrade", "Jobber"],
    faqs: [
      { q: "Will it give customers prices?", a: "Only ranges you've set, like \"most bathroom refits are £x to £y depending on tiling\". It never sends a fixed quote; you do that." },
      { q: "Can it use my existing WhatsApp number?", a: "Yes. It works with WhatsApp Business on the number you already use, and leaves friends and family alone." },
      { q: "What about Checkatrade leads?", a: "They come into the same inbox, and WorkBot drafts a reply that waits for your yes." },
    ],
    guide: "ai-for-tradespeople-uk",
  },
  {
    slug: "health",
    name: "Health and wellbeing practitioners",
    short: "health practitioners",
    who: ["Physiotherapists", "Osteopaths and chiropractors", "Dietitians and nutritionists", "Counsellors and therapists", "Sports massage therapists", "Small private clinics"],
    title: "AI receptionist for physios, therapists and private practitioners",
    h1: "Answer booking enquiries between clients, not after them.",
    description: "HeyWorkBot answers new client enquiries, explains your services and prices, and offers times from your diary or Cliniko or Halaxy. Clinical questions always come to you, and health details are handled with extra care.",
    problems: [
      { title: "You can't answer mid-session", body: "Enquiries come in while you're with a client. By the time you reply, they may have booked elsewhere." },
      { title: "Admin eats your evenings", body: "Explaining what an initial assessment involves, prices and availability, over and over." },
      { title: "Health information needs care", body: "People share symptoms and medical history in messages. That data needs handling properly." },
    ],
    helps: [
      "Answers new client enquiries with your services, what to expect and your prices.",
      "Offers real free times from your calendar, Cliniko or Halaxy.",
      "Never gives clinical advice: symptoms, medication and anything clinical come straight to you.",
      "Masks NHS numbers and similar details before the AI sees a message, and never stores them.",
      "Follows up people who asked about appointments but didn't book.",
      "Keeps a full record of what was said and who approved it.",
    ],
    example: {
      who: "Priya, a physiotherapist with a small practice",
      role: "a physio",
      setUp: "Priya connected her practice email, her website contact form and Cliniko, and gave WorkBot her services, prices, what an initial assessment involves and her cancellation policy.",
      day: [
        { time: "08:05", what: "Overnight, someone asked if Priya treats running injuries. WorkBot drafts a reply explaining the initial assessment and price, and offers two free times from Cliniko. Priya approves it before her first client." },
        { time: "11:20", what: "A new enquiry describes knee pain in detail and asks what's wrong. WorkBot doesn't guess: it tells Priya there's a clinical question waiting, and drafts only a holding reply for her to check." },
        { time: "13:00", what: "Between sessions Priya answers the clinical question herself and approves the booking reply. The client books Friday at 10." },
        { time: "16:45", what: "Someone who asked about prices last week never booked. WorkBot drafts one gentle follow-up for Priya to send." },
      ],
      after: "Priya spends her breaks approving replies instead of writing them, and clinical questions always reach her.",
    },
    careful: "WorkBot never diagnoses, gives clinical advice or comments on medication. Health questions, complaints and anything urgent come straight to you.",
    connects: ["Gmail", "Outlook", "Your website", "WhatsApp", "Google Calendar", "Cliniko", "Halaxy", "Calendly"],
    faqs: [
      { q: "Will it give health advice?", a: "No. Anything clinical, including symptoms, medication and test results, comes to you. WorkBot handles the admin around bookings." },
      { q: "Is health information safe?", a: "Messages and contacts are stored in London. NHS, bank and card numbers are masked before the AI sees a message and never stored, and you can export or erase one person's data when they ask." },
      { q: "Does it work with Cliniko or Halaxy?", a: "Yes. It can offer free times from your practice diary, so nothing is double-booked." },
    ],
    guide: "ai-for-physios-and-therapists",
  },
  {
    slug: "beauty",
    name: "Beauty and personal care",
    short: "salons and beauty businesses",
    who: ["Hair salons and barbers", "Beauty therapists", "Nail technicians", "Lash and brow artists", "Aesthetics clinics", "Mobile beauty"],
    title: "AI assistant for salons, barbers and beauty businesses",
    h1: "Keep your chair full without answering DMs all day.",
    description: "HeyWorkBot answers Instagram, Facebook and WhatsApp enquiries in your style, explains your treatments and prices, and offers free appointments. You approve every reply.",
    problems: [
      { title: "DMs at all hours", body: "Clients message on Instagram, Facebook and WhatsApp, often late at night, and expect a quick answer." },
      { title: "Your hands are busy", body: "You can't reply mid-appointment, and gaps in the diary go unfilled." },
      { title: "Price and availability questions", body: "\"How much for a full set?\" \"Any space Saturday?\" The same questions, many times a day." },
    ],
    helps: [
      "Answers Instagram, Facebook and WhatsApp messages in one inbox.",
      "Explains treatments, prices and patch-test rules from what you've told it.",
      "Offers real free times from your calendar or Calendly.",
      "Writes in your tone, warm and friendly, not like a bot.",
      "Asks happy clients for a review after their appointment.",
      "Complaints and reactions to treatments come straight to you.",
    ],
    example: {
      who: "Amy, who runs a two-chair salon",
      role: "a salon",
      setUp: "Amy connected her salon Instagram, Facebook page, WhatsApp and Google Calendar, and added her price list, patch-test rule and how she likes to sound.",
      day: [
        { time: "23:10", what: "The night before, an Instagram DM asks for the price of a balayage. WorkBot drafts a reply with Amy's price range and asks about hair length. It's waiting for her in the morning." },
        { time: "08:30", what: "Amy approves it with her coffee. The client replies with a photo, and WorkBot offers Saturday at 11 or Tuesday at 2." },
        { time: "11:45", what: "A WhatsApp asks for lashes tomorrow. WorkBot explains the 48-hour patch test and offers a patch test today plus a slot later in the week." },
        { time: "17:00", what: "Yesterday's clients get a thank-you with Amy's review link, sent once she's approved the wording." },
      ],
      after: "Amy's DMs get answered the same day, and she approves replies between clients instead of typing them at midnight.",
    },
    careful: "WorkBot never skips your patch-test or safety rules, and reactions, complaints and refund questions come straight to you.",
    connects: ["Instagram", "Facebook", "Messenger", "WhatsApp", "Google Calendar", "Calendly", "Gmail", "Outlook"],
    faqs: [
      { q: "Does it work with Instagram DMs?", a: "Yes, through your business Instagram account, alongside Facebook, WhatsApp and email in one inbox." },
      { q: "Will it sound like me?", a: "You tell it how you talk, and it writes that way. You see every reply before it goes until you decide otherwise." },
      { q: "Can it book appointments?", a: "It offers real free times from your calendar or Calendly and confirms the one the client picks." },
    ],
    guide: "ai-for-salons-and-beauty",
  },
  {
    slug: "professional-services",
    name: "Professional services",
    short: "professional services",
    who: ["Accountants and bookkeepers", "Solicitors and conveyancers", "Consultants and coaches", "Architects and surveyors", "Financial and mortgage advisers", "Recruiters"],
    title: "AI assistant for accountants, consultants and small professional firms",
    h1: "Reply to new enquiries the same day, even in your busy season.",
    description: "HeyWorkBot answers new client enquiries from email and your website, explains what you offer, gathers the details you need and books an introductory call. You approve every reply, and advice always comes from you.",
    problems: [
      { title: "Enquiries wait during busy weeks", body: "Deadlines, client work and meetings mean new enquiries sit in the inbox for days." },
      { title: "Lots of back-and-forth", body: "Before you can quote you need the basics: what they need, how big, by when." },
      { title: "Advice must come from you", body: "You can't let software give advice, so most tools feel too risky." },
    ],
    helps: [
      "Answers new enquiries from email and your website form with what you offer and how you work.",
      "Asks the questions you need answered before a quote or call.",
      "Offers times for an introductory call from your calendar or Calendly.",
      "Never gives advice: anything that needs your judgement is handed to you.",
      "Follows up proposals that go quiet, politely and once.",
      "Keeps a record of every message and approval.",
    ],
    example: {
      who: "Tom, a bookkeeper who works with a part-time assistant",
      role: "a bookkeeper",
      setUp: "Tom connected his Outlook, his website form and Calendly, and gave WorkBot his services, starting fees and the questions he asks every new client.",
      day: [
        { time: "09:00", what: "Two website enquiries arrived overnight. WorkBot drafts replies explaining his monthly bookkeeping service and asking about turnover, software and VAT registration. Tom approves both." },
        { time: "12:40", what: "One replies with the details. WorkBot offers three slots for a 20-minute intro call from Calendly." },
        { time: "14:15", what: "Someone asks whether they can claim a cost against tax. WorkBot doesn't answer: it passes the question to Tom." },
        { time: "16:30", what: "A proposal Tom sent last week has had no reply. WorkBot drafts a short follow-up for him to send." },
      ],
      after: "New enquiries hear back the same day, Tom arrives at intro calls with the basics already gathered, and advice still only comes from him.",
    },
    careful: "WorkBot never gives legal, tax, financial or professional advice. It handles the admin around enquiries; anything needing your judgement comes to you.",
    connects: ["Gmail", "Outlook", "Your website", "Calendly", "Google Calendar", "WhatsApp"],
    faqs: [
      { q: "Will it give advice to clients?", a: "No. It answers questions about your services and process, and passes anything needing professional judgement to you." },
      { q: "Can it book discovery calls?", a: "Yes. It offers free times from your calendar or Calendly and confirms the one they pick." },
      { q: "Is client data kept confidential?", a: "Messages and contacts are stored in London, the AI never sees email addresses or phone numbers, and every step is recorded." },
    ],
    guide: "ai-for-accountants-and-consultants",
  },
];

export const industryBySlug = (slug: string) => INDUSTRIES.find((i) => i.slug === slug);
