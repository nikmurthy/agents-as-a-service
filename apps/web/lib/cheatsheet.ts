// "How to use AI in your business": the free cheat sheet behind /ai-cheat-sheet (email first).
// Plain advice for UK sole traders and small teams; nothing here depends on buying HeyWorkBot.

export const CHEAT_SHEET = {
  title: "How to use AI in your business",
  subtitle: "A one-page cheat sheet for sole traders and small teams",
  lights: [
    { colour: "Green", label: "Let AI do it", items: ["First drafts of emails and replies", "Rewording something to sound friendlier or shorter", "Turning notes into a checklist or price list", "Social posts and website wording ideas", "Summarising a long email or document"] },
    { colour: "Amber", label: "AI drafts, you check", items: ["Replies to customers", "Quotes and price ranges", "Booking confirmations", "Follow-ups on quotes", "Anything with dates, numbers or names in it"] },
    { colour: "Red", label: "You only", items: ["Complaints and disputes", "Emergencies and safety", "Health, legal, tax or financial advice", "Fixed prices and contracts", "Anything you'd be uneasy defending if it went wrong"] },
  ],
  prompts: [
    { use: "Reply to an enquiry", prompt: "I'm a [your trade] in [area]. Write a short, friendly reply to this enquiry. Thank them, confirm I cover their area, and ask for [photos / rough size / postcode / preferred dates]. Sign it [name]. Don't give a price. Enquiry: [paste, with names and contact details removed]" },
    { use: "Chase a quote", prompt: "Write a short, polite follow-up to a customer I quoted [x] days ago for [job]. No pressure, offer to answer questions, and make it easy to say no. Under 60 words." },
    { use: "Answer a common question", prompt: "Here are my notes on [topic, e.g. how I price bathroom refits]. Turn them into a clear answer I can reuse for customers, in plain UK English, under 100 words." },
    { use: "Ask for a review", prompt: "Write a warm thank-you message to a customer after [job], asking them to leave a review at [link]. Two or three sentences." },
    { use: "Tidy up your prices", prompt: "Turn this rough list of my prices into a clear price guide with 'from' prices and what changes the cost: [paste]" },
  ],
  rules: [
    "Don't paste customers' names, phone numbers, addresses or health details into a free chatbot. Remove them first.",
    "Check every fact, date and number before anything goes to a customer.",
    "You're responsible for what's sent in your name, whoever (or whatever) wrote it.",
    "Tell customers if they're dealing with AI when it matters to them.",
    "Under UK GDPR, know where your customer data goes, and list any AI tool in your privacy notice.",
  ],
  start: [
    "Write down the ten questions customers ask you most, and your answers.",
    "Write your prices as ranges, with what changes them.",
    "List what you always need to know before quoting or booking.",
    "Pick one task from the green list and try it this week.",
    "Once you trust it, move one amber task over, and keep checking.",
  ],
} as const;
