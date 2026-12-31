import type { LegalTexts } from './legal.tsx';

export const legalEn: LegalTexts = {
  notice: {
    lead: 'Who publishes Suscito, where your data is, and how to reach us.',
    parts: [
      [
        'Publisher',
        'Suscito is an online service published by Kete (kete.digital), an independent business.',
        'Contact: contact@kete.digital',
      ],
      [
        'Hosts and providers',
        '- Database: Neon, Inc., in a data centre in Frankfurt, Germany (European Union).',
        '- Application server: Contabo GmbH, Aschauer Straße 32a, 81549 Munich, Germany.',
        '- E-mail delivery: Resend, Inc.',
      ],
      [
        'Property',
        'The Suscito name, texts and interface belong to Kete. What you put in it belongs to you.',
      ],
      [
        'Report content or a vulnerability',
        'Write to contact@kete.digital and describe the problem.',
      ],
    ],
  },
  terms: {
    lead: 'The rules between Kete, which publishes Suscito, and you who use it. They apply as soon as you create your account.',
    parts: [
      [
        'The service',
        'Suscito receives messages, files them in cases and a base, and has replies prepared by agents you set up. It is under construction: features still change. No payment is asked for today.',
      ],
      [
        'Your account',
        'It is personal. Keep your password to yourself. If you think someone knows it, change it with “Forgot password” and write to us.',
      ],
      [
        'Your agents',
        'They think with your own subscription, on your own machine, under the terms of that provider: it is up to you to follow them.',
        'An agent can be wrong. At the start, every message waits for a person’s approval. If you give it the right to act alone, you answer for what it sends.',
      ],
      [
        'What is forbidden',
        'Using Suscito for anything illegal, for unsolicited messages, to harm someone or to attack the service.',
      ],
      [
        'Your data',
        'What you put in Suscito belongs to you. Kete uses it only to run the service. The base exports as CSV at any time.',
      ],
      [
        'Availability and liability',
        'Kete does its best to keep Suscito running without interruption, without being able to guarantee it. Kete is liable for direct damage caused by a proven breach of its obligations, not for indirect damage.',
      ],
      [
        'End',
        'You can ask for your account or a company to be deleted at contact@kete.digital. Kete may close an account used against these rules, after warning you when possible.',
      ],
      [
        'Changes to the terms',
        'A new version is dated and shown to you on your next visit: you accept it to go on.',
      ],
      [
        'Applicable law',
        'The law of the country where Kete operates applies, subject to the mandatory rules of your country. In case of disagreement, we first look for an amicable solution for 30 days.',
      ],
    ],
  },
  privacy: {
    lead: 'What Suscito keeps about you, why, and who it entrusts it to. This page describes what Suscito really does today.',
    parts: [
      [
        'Who is responsible',
        'For your account: Kete, contact@kete.digital. For what a company puts in its space, that company is responsible, and Kete works for it: see “Data processing”.',
      ],
      [
        'What is kept about your account',
        '- Your name and e-mail, to open your account, show you to the members of your companies and notify you.',
        '- Your password, never in clear: only its fingerprint (scrypt).',
        '- If you ask for an invitation, your address is sent to Kete by e-mail, to answer you. It is not recorded in Suscito, and you can ask for it to be deleted at contact@kete.digital.',
        '- Your language, your roles, and who replaces you when you are away.',
        '- The version of the terms you accepted, and its date.',
        '- A fingerprint of each open session, 30 days at most.',
        '- A fingerprint of each new-password link, one hour, and of each invitation with the invited address, seven days.',
        '- A fingerprint of your machine’s key, and its state.',
        '- For each device you ask to be told on: its name, the address its browser gives and the key that seals for it. Erased when you remove it or sign out.',
        '- For each assistant you let in: its name, where it comes from, what it may do and when it last came. All of it is erased when you take it away.',
        '- For each service you connect: its address, the list of its tools, the key or permission that opens it, sealed, and its last uses. All of it is erased when you remove the service.',
      ],
      [
        'What is kept in a company',
        'Messages received and sent, cases, conversations, attached files, records and their history, agents and their settings. All its members can read them.',
        'When a company opens a form to the public, what you answer there, without an account, becomes a record of that company: it decides of its use, and the page says how to reach it. To prevent mass sending, the address of your connection is counted in memory for one hour. It is neither recorded nor shown to the company.',
      ],
      [
        'Who it is entrusted to',
        '- Neon keeps the base, in Frankfurt. Contabo runs the application and keeps the attached files and the sealed copies of the database, in Germany. Resend delivers the e-mails, and receives those written to the address of your company if you create one. If you connect a channel of your messaging, the title and the beginning of what awaits you are sent there.',
        '- Google turns your voice into words, speaks for the agent, reads a message aloud and sums up a call, only when you call an agent, dictate, send a voice message or listen to a message. The sound goes through our server and is not kept there, except a voice message you send: it stays in the conversation until you delete it; what the agent knows and reads during the call is sent to this service. The words said stay in the conversation, as if you had written them.',
        '- Google also reads, in a conversation of several that has an agent in it, the messages that name no one: it says which agent they are for. It receives the message, the six before it, the names of those present and what each agent can do. It receives nothing of a conversation of two, nor between people only.',
        '- Google writes the instructions of an agent or a skill, only when you ask for it in a sentence. It receives that sentence and, for an agent, its name, its role, the purpose of its teams and its instructions already written.',
        '- The provider of your AI subscription: when an agent works, the content of the case goes through your machine and that service, under your own account there.',
        '- The services you connect yourself: they receive what an agent asks of them or writes there, in your name.',
        '- The assistants you let in yourself: they receive what they read here in your name, within the limit you chose.',
        '- The notification service of your browser (Google, Apple, Mozilla or Microsoft), if you ask to be told on a device: it carries sealed content it cannot read.',
        'Kete sells no data and shows no advertising.',
      ],
      [
        'For how long',
        'As long as your account or the company exists. A deleted record stays in the history, so it can be undone. A file sent but never attached to a message is erased after a day. You delete a company (Administration, The company) or your account (Your account) yourself: all that is its own, or yours alone, is erased at once. A sealed copy of the database is made each night, to recover it after a failure, and kept for fourteen days: what you delete is gone from the copies within fifteen days. What you wrote in a company that goes on stays there, without your address.',
      ],
      [
        'Your rights',
        'See, correct, receive or have your data deleted, or object to its use: write to contact@kete.digital. You can also turn to the data protection authority of your country.',
      ],
      [
        'Security',
        'Exchanges are encrypted. Each company is separated from the others in the database itself. Passwords and keys are kept only as fingerprints.',
      ],
    ],
  },
  cookies: {
    lead: 'Suscito tracks nobody. It uses only what it needs to work, so there is no banner.',
    parts: [
      [
        'The complete list',
        '- suscito_session: keeps you signed in. 30 days, erased when you sign out.',
        '- suscito_lang: the language you chose. One year.',
        '- suscito_theme: light or dark, if you chose it. One year.',
        '- suscito_company: the last company opened, to come back to it. One year.',
        '- suscito_bar: the second bar of the menu, open or folded. One year.',
        '- suscito_notices: that you answered “Not now” to notifications. One year.',
      ],
      [
        'In the tab',
        'What you are writing stays in your browser until it is sent, you sign out or the tab closes. An application opened by itself in a tab is noted there, so that it stays when the page is loaded again. None of this is transmitted.',
      ],
    ],
  },
  processing: {
    lead: 'When you put data about your clients or contacts in Suscito, you remain responsible for it. Kete processes it for you, under these rules.',
    parts: [
      [
        'Purpose',
        'Receive, file, show and send your messages and records, on your instructions: those you give in the application.',
      ],
      [
        'Data and people',
        'Those you choose: most often name, address, phone and content of your contacts’ messages, and what they answer to your public forms. You say on each form what the answers are for. Do not put sensitive data in it unless necessary.',
      ],
      [
        'What Kete commits to',
        '- Use this data only for the service.',
        '- Keep access to those who need it, bound to confidentiality.',
        '- Separate each company from the others in the database, and encrypt exchanges.',
        '- Tell you without delay if a breach of your data is discovered.',
        '- Help you answer the requests of the people concerned.',
        '- Delete or return the data at the end, at your request.',
      ],
      [
        'Sub-processors',
        'Neon, Inc. (database, Frankfurt), Contabo GmbH (server, files and sealed copies of the database, Germany), Resend, Inc. (e-mails), Google (voice of the calls, of voice messages and of dictation, reading aloud, summary of the calls, if used; choice of the agent that answers in a conversation of several; writing of instructions and skills, on request). A change is announced on this page, with a new date.',
        'The provider of your AI subscription is not a sub-processor of Kete: you use it under your own account.',
      ],
      ['A question, an audit', 'contact@kete.digital'],
    ],
  },
};
