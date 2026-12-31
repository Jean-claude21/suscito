// What several of the ready models teach their agents: a first way of doing, that people make theirs.
import type { CompanyModelInput } from '../shape.ts';
import { inWords, type Locale } from './kit.ts';

type Taught = NonNullable<CompanyModelInput['skills']>[number];
/** Its steps, one a line. */
export const taught = (id: string, name: string, about: string, steps: string[]): Taught => ({
  id,
  name,
  about,
  text: steps.map((s, i) => `${i + 1}. ${s}`).join('\n'),
});

export function quoteSkill(id: string, locale: Locale): Taught {
  const t = inWords(locale);
  return taught(
    id,
    t('Préparer un devis', 'Prepare a quote'),
    t(
      'Avant de créer un devis, ou d’en remplir les lignes.',
      'Before creating a quote, or filling in its lines.',
    ),
    t(
      [
        'Relire la demande en entier et noter ce qui est demandé, en quelle quantité et pour quand.',
        'Chercher si le client a déjà un devis : reprendre les mêmes mots et la même unité.',
        'Écrire une ligne pour chaque chose demandée, avec un nom que le client reconnaît.',
        'Prendre chaque prix au Catalogue. S’il n’y est pas, laisser le prix vide et le dire.',
        'Ne rien ajouter que la demande ne dit pas. Si quelque chose semble oublié, le proposer à part.',
        'Finir par ce qui manque pour l’envoyer, une chose par ligne.',
      ],
      [
        'Read the whole request and note what is asked, how much of it and for when.',
        'Look for a quote this client had before: use the same words and the same unit.',
        'Write one line for each thing asked, with a name the client recognises.',
        'Take each price from the Catalogue. When it is not there, leave the price empty and say so.',
        'Add nothing the request does not say. If something seems forgotten, suggest it apart.',
        'End with what is missing before it can be sent, one thing a line.',
      ],
    ),
  );
}

export function reminderSkill(id: string, locale: Locale): Taught {
  const t = inWords(locale);
  return taught(
    id,
    t('Écrire une relance', 'Write a reminder'),
    t(
      'Quand une facture n’est pas payée à sa date.',
      'When an invoice is not paid on its due date.',
    ),
    t(
      [
        'Vérifier que la facture n’est pas payée, et depuis quand elle devait l’être.',
        'Regarder si le client a écrit depuis : s’il a posé une question, y répondre d’abord ou le dire.',
        'Écrire cinq lignes au plus, polies : le numéro, le montant, la date prévue.',
        'La première fois, supposer un oubli. Ensuite, demander une date de paiement.',
        'Ne parler ni de pénalité ni de poursuite : une personne en décide.',
      ],
      [
        'Check that the invoice is not paid, and since when it should have been.',
        'See whether the client wrote since: if they asked something, answer it first, or say so.',
        'Write five lines at most, polite: the number, the amount, the date it was due.',
        'The first time, take it as an oversight. After that, ask for a payment date.',
        'Mention no penalty and no legal action: a person decides that.',
      ],
    ),
  );
}
