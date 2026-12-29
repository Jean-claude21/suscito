import type { AppFileInput } from '../shape.ts';
import { part } from '../part.ts';

/** A first loop any company can use: a message is understood and filed, then answered with an accord. */
const TEXT = {
  fr: {
    app: 'Première boucle',
    aboutApp:
      'Un message arrive : un agent le comprend et range le contact, un autre prépare la réponse, que vous acceptez avant qu’elle parte.',
    asks: [
      {
        name: 'Trouver qui rappeler',
        say: 'À qui n’a-t-on rien répondu depuis longtemps ? Dis pourquoi, en une ligne chacun.',
      },
      { name: 'Écrire à quelqu’un', say: 'Prépare un message pour ce contact : ', wait: true },
    ],
    home: 'Accueil',
    count: 'Contacts, au total',
    last: 'Derniers contacts',
    model: 'Contacts',
    about: 'Les personnes qui vous écrivent.',
    name: 'Nom',
    email: 'E-mail',
    phone: 'Téléphone',
    notes: 'À savoir',
    reader: { name: 'Nora', role: 'Lit ce qui arrive et le range' },
    writer: { name: 'Basile', role: 'Prépare les réponses' },
    read: {
      name: 'Comprendre les messages',
      purpose:
        'Lire le message. Retrouver le contact par son adresse, ou créer sa fiche avec ce que le message dit vraiment. Dire en une phrase ce qu’il demande, et ce qui manque pour lui répondre. Ne jamais compléter avec une supposition.',
      title: 'Demande comprise',
      need: 'Ce qui est demandé, en une phrase',
      contact: 'La fiche du contact',
      missing: 'Ce qui manque, ou « rien »',
    },
    answer: {
      name: 'Préparer la réponse',
      purpose:
        'Écrire au contact une réponse courte et polie, dans sa langue : reprendre ce qui a été compris, demander ce qui manque. Ne promettre ni prix, ni date, ni rien qui ne soit pas écrit dans le dossier ou dans la base. Si le message n’appelle pas de réponse, ne rien envoyer et dire pourquoi.',
      title: 'Réponse préparée',
      summary: 'Ce qui a été répondu, en une phrase',
    },
  },
  en: {
    app: 'First loop',
    aboutApp:
      'A message arrives: one agent understands it and files the contact, another prepares the reply, which you accept before it leaves.',
    asks: [
      {
        name: 'Find whom to call back',
        say: 'Who has had no answer from us for a long time? Say why, one line each.',
      },
      { name: 'Write to someone', say: 'Prepare a message for this contact: ', wait: true },
    ],
    home: 'Home',
    count: 'Contacts, in total',
    last: 'Latest contacts',
    model: 'Contacts',
    about: 'The people who write to you.',
    name: 'Name',
    email: 'E-mail',
    phone: 'Phone',
    notes: 'Good to know',
    reader: { name: 'Nora', role: 'Reads what arrives and files it' },
    writer: { name: 'Basile', role: 'Prepares the replies' },
    read: {
      name: 'Understand messages',
      purpose:
        'Read the message. Find the contact by their address, or create their record with what the message really says. Say in one sentence what they ask, and what is missing to answer. Never fill a gap with a guess.',
      title: 'Request understood',
      need: 'What is asked, in one sentence',
      contact: 'The record of the contact',
      missing: 'What is missing, or “nothing”',
    },
    answer: {
      name: 'Prepare the reply',
      purpose:
        'Write the contact a short and polite reply, in their language: say what was understood, ask for what is missing. Promise no price, no date, nothing that is not written in the case or in the base. If the message calls for no reply, send nothing and say why.',
      title: 'Reply prepared',
      summary: 'What was answered, in one sentence',
    },
  },
};

const [CONTACTS, READER, WRITER] = [part(1), part(2), part(3)];
const [HOME, COUNT, LAST] = [part(31), part(11), part(12)];

export function firstLoop(locale: 'fr' | 'en'): AppFileInput {
  const t = TEXT[locale];
  return {
    suscito: 1,
    name: t.app,
    about: t.aboutApp,
    icon: 'mail',
    holder: WRITER,
    models: [
      {
        id: CONTACTS,
        name: t.model,
        description: t.about,
        fields: [
          { kind: 'text', key: 'title', label: t.name, required: true },
          { kind: 'text', key: 'email', label: t.email, format: 'email' },
          { kind: 'text', key: 'phone', label: t.phone, format: 'phone' },
          { kind: 'text', key: 'notes', label: t.notes, long: true },
        ],
      },
    ],
    agents: [
      { id: READER, definition: t.reader },
      { id: WRITER, definition: t.writer },
    ],
    attributions: [
      {
        definition: {
          name: t.read.name,
          purpose: t.read.purpose,
          holder: { kind: 'agent', id: READER },
          wake: { facts: ['message'] },
          result: {
            fact: 'request',
            title: t.read.title,
            fields: [
              { kind: 'text', key: 'need', label: t.read.need, long: true, required: true },
              { kind: 'link', key: 'contact', label: t.read.contact, model: CONTACTS },
              { kind: 'text', key: 'missing', label: t.read.missing, long: true, required: true },
            ],
          },
        },
      },
      {
        definition: {
          name: t.answer.name,
          purpose: t.answer.purpose,
          holder: { kind: 'agent', id: WRITER },
          wake: { facts: ['request'] },
          result: {
            fact: 'reply',
            title: t.answer.title,
            fields: [
              { kind: 'text', key: 'summary', label: t.answer.summary, long: true, required: true },
            ],
          },
        },
      },
    ],
    tasks: t.asks.map((ask, i) => ({ ...ask, id: part(51 + i), model: CONTACTS })),
    pages: [
      { id: part(41), name: t.home, aim: 'home', board: HOME },
      { id: part(42), name: t.model, aim: 'list', model: CONTACTS },
    ],
    views: [
      { id: COUNT, view: { name: t.count, model: CONTACTS, shape: 'number' } },
      { id: LAST, view: { name: t.last, model: CONTACTS, fields: ['email', 'phone'] } },
    ],
    boards: [
      {
        id: HOME,
        name: t.home,
        tiles: [
          { view: COUNT, width: 1 },
          { view: LAST, width: 4 },
        ],
      },
    ],
  };
}
