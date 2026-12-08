// Questions people ask about HeyWorkBot, answered plainly. Each answer stands on its own (it may be quoted alone,
// e.g. by an AI assistant), so it names HeyWorkBot rather than saying "it". Keep every answer true to the product:
// change it in the same change as the product. Prices are set by the owner.

export interface Faq { q: string; a: string[] }
export interface FaqGroup { title: string; items: Faq[] }

export const FAQ: FaqGroup[] = [
  {
    title: "The basics",
    items: [
      {
        q: "What is HeyWorkBot?",
        a: [
          "HeyWorkBot is an AI front office for sole traders and small teams in the UK, such as tradespeople, health and wellbeing practitioners and other service businesses. It answers customer enquiries in the owner's own tone, offers real free times from their diary, chases quotes that go quiet and asks for feedback once a job is done.",
          "The owner stays in charge: HeyWorkBot writes the reply, and the owner approves it with one tap. Every step is written to an audit trail the owner can search and export.",
        ],
      },
      {
        q: "Who is HeyWorkBot for?",
        a: [
          "Sole traders and small teams who lose time, or work, answering messages: flooring fitters, plumbers, electricians, decorators, cleaners, dietitians, physiotherapists, therapists, beauty and hair professionals, and similar businesses.",
          "It suits people who are busy doing the work itself (on site, with a client, driving) and can't reply to every WhatsApp, email and form straight away.",
        ],
      },
      {
        q: "How is HeyWorkBot different from a chatbot on my website?",
        a: [
          "A website chatbot talks to visitors on one page, usually from a script. HeyWorkBot works across the places customers actually get in touch (email, WhatsApp, website forms and trade directories), writes replies that sound like the owner, checks the diary before offering times, and follows up later.",
          "It also knows when not to answer: complaints, emergencies, health questions and anything outside the owner's rules go to the owner instead.",
        ],
      },
      {
        q: "Is HeyWorkBot a virtual receptionist?",
        a: [
          "It does much of what a receptionist does for enquiries (answering, booking, reminding and following up), but in writing and at a fraction of the cost. HeyWorkBot doesn't answer phone calls yet. When a reply should be a phone call, it tells the owner who to call and what to say.",
        ],
      },
      {
        q: "Can I use HeyWorkBot now?",
        a: [
          "HeyWorkBot is opening to businesses in stages. Sign up at heyworkbot.com for a 2-week free trial. We set each business up personally, so we'll be in touch to get you started.",
        ],
      },
    ],
  },
  {
    title: "How it works",
    items: [
      {
        q: "Which channels does HeyWorkBot work with?",
        a: [
          "Email (Gmail and Outlook), WhatsApp, enquiry forms on your website, trade directory and lead sites such as Checkatrade, Instagram and Facebook messages, and Google Calendar for bookings.",
          "Customers keep using whatever they already use. Replies go back the same way, or by the route you prefer.",
        ],
      },
      {
        q: "Can I keep my own WhatsApp number?",
        a: [
          "Yes. A sole trader can connect the number they already use in the WhatsApp Business app and carry on using the app as normal. People saved in your phone are left alone unless they're already customers, and if you answer someone yourself, the reply HeyWorkBot had ready is dropped so nobody gets two.",
        ],
      },
      {
        q: "Does HeyWorkBot send messages without asking me?",
        a: [
          "Not unless you say so. By default, every reply waits for your OK. After you've approved several replies of one kind without changing them, HeyWorkBot may offer to send that kind on its own. It never switches this on by itself, it still shows you some of them as spot checks, and it tells you each time it sends one.",
          "Complaints, emergencies, health questions and new leads from directories always come to you.",
        ],
      },
      {
        q: "How does HeyWorkBot learn to sound like me?",
        a: [
          "You give it your services, prices, sign-off and tone, and you can paste a few replies you've written before. Every reply is then checked by a second AI reviewer for tone, clarity, accuracy and safety before it reaches you.",
        ],
      },
      {
        q: "Can HeyWorkBot book appointments?",
        a: [
          "Yes. With Google Calendar connected, HeyWorkBot offers up to three real free times, keeps them pencilled in while the customer chooses, and books the one they pick. It never double-books.",
          "If you take bookings in your own system (for example Cliniko, Halaxy, Fresha or Calendly), it can send your booking link instead. Or you can choose to arrange every time yourself.",
        ],
      },
      {
        q: "What does HeyWorkBot do with complaints or tricky messages?",
        a: [
          "It doesn't try to handle them alone. Complaints, emergencies, clinical or legal questions, and anything outside your rules are flagged as \"Needs you\", with a draft reply ready for you to change or send.",
        ],
      },
      {
        q: "What is the audit trail?",
        a: [
          "A record of every step for each customer: when the message arrived, how it was sorted, which times were offered, what was written, who approved it and when it was sent. It never holds what people wrote, only what happened. You can search it and export it, which helps if a customer disputes something or a regulator asks.",
        ],
      },
    ],
  },
  {
    title: "Price",
    items: [
      {
        q: "How much does HeyWorkBot cost?",
        a: [
          "Two plans, both plus VAT: Starter is £49 a month for up to 40 enquiries, and Busy is £99 a month for up to 100 enquiries. Extra enquiries are £1 each. There's a 2-week free trial first, up to 20 enquiries, with no card needed. The 2 weeks start once you're set up.",
          "Everything is included: the AI, your channels and the audit trail. You don't need your own AI account. See heyworkbot.com/pricing.",
        ],
      },
      {
        q: "How does the free trial work?",
        a: [
          "You get 2 weeks free, with no card needed. We set your business up with you first, so WorkBot knows your prices, hours and tone, and the 2 weeks start from then.",
          "The trial covers up to 20 enquiries. If you reach 20 before the 2 weeks are up, the trial ends there. At the end you choose a plan to carry on. If you don't, WorkBot stops and you're not charged anything.",
        ],
      },
      {
        q: "What counts as an enquiry?",
        a: [
          "One whole conversation with a customer, from their first message to the end, however many messages go back and forth. A follow-up on the same conversation doesn't count as a new enquiry.",
        ],
      },
      {
        q: "Do I need ChatGPT, Claude or any AI account?",
        a: [
          "No. HeyWorkBot includes the AI. You connect your email, WhatsApp and calendar by signing in to them, and that's it. Larger firms that already have their own AI account can talk to us about using it.",
        ],
      },
    ],
  },
  {
    title: "Your data",
    items: [
      {
        q: "Where is my data stored?",
        a: [
          "Messages, contacts and the audit trail are stored in London. To read messages and write replies, HeyWorkBot sends the message text to its AI provider, Anthropic (the makers of Claude), which may process it in the United States under UK GDPR transfer safeguards. Anthropic doesn't use it to train its models.",
          "Before anything reaches the AI, customers' email addresses and phone numbers are taken out.",
        ],
      },
      {
        q: "Is HeyWorkBot GDPR compliant?",
        a: [
          "HeyWorkBot is built for UK GDPR. Each business's data is kept separate from every other's, connection passwords and tokens are stored encrypted, message text is deleted after a period you choose, and you can export or erase everything held about one person. You stay in control of what is sent.",
          "For health practitioners, health details are kept for less time by default and are never written to the audit trail.",
        ],
      },
      {
        q: "Will my customers know they're talking to AI?",
        a: [
          "Replies go out from you, after you've approved them, in your words. We recommend telling customers that you use an assistant to help you reply, for example in your privacy notice or email signature. Where the law or your professional body requires it, you must say so.",
        ],
      },
    ],
  },
];
