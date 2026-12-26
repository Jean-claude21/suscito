import type { FieldInput } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import { randomUUID } from 'node:crypto';
import type { Engine } from '../../engine.ts';

/** A first loop any company can use: a message is understood and filed, then answered with an accord. */
const TEXT = {
  fr: {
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

export async function installStarter(
  tx: Scoped,
  { base, work }: Engine,
  owner: string,
  locale: 'fr' | 'en',
): Promise<void> {
  // Twice at the same moment makes one: the second waits, then finds it filled.
  await tx.query(`select pg_advisory_xact_lock(hashtextextended(kete_space()::text, 2))`);
  if ((await work.attributions(tx)).length || (await work.agents(tx)).length)
    throw new KeteError('not_empty', 409);
  const t = TEXT[locale];
  const model = randomUUID();
  const fields: FieldInput[] = [
    { kind: 'text', key: 'title', label: t.name, required: true },
    { kind: 'text', key: 'email', label: t.email, format: 'email' },
    { kind: 'text', key: 'phone', label: t.phone, format: 'phone' },
    { kind: 'text', key: 'notes', label: t.notes, long: true },
  ];
  await base.write(
    tx,
    { level: 'manage' },
    {
      actor: { kind: 'person', id: owner },
      via: 'app',
      ops: [{ kind: 'model.create', id: model, name: t.model, description: t.about, fields }],
    },
  );
  const reader = await work.saveAgent(tx, { owner, definition: t.reader });
  const writer = await work.saveAgent(tx, { owner, definition: t.writer });
  await work.saveAttribution(tx, {
    definition: {
      name: t.read.name,
      purpose: t.read.purpose,
      holder: { kind: 'agent', id: reader.id },
      wake: { facts: ['message'] },
      result: {
        fact: 'request',
        title: t.read.title,
        fields: [
          { kind: 'text', key: 'need', label: t.read.need, long: true, required: true },
          { kind: 'link', key: 'contact', label: t.read.contact, model },
          { kind: 'text', key: 'missing', label: t.read.missing, long: true, required: true },
        ],
      },
    },
  });
  await work.saveAttribution(tx, {
    definition: {
      name: t.answer.name,
      purpose: t.answer.purpose,
      holder: { kind: 'agent', id: writer.id },
      wake: { facts: ['request'] },
      result: {
        fact: 'reply',
        title: t.answer.title,
        fields: [
          { kind: 'text', key: 'summary', label: t.answer.summary, long: true, required: true },
        ],
      },
    },
  });
}
