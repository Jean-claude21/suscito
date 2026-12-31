import { INSTALLER } from '../../../apps/index.ts';
import { AGENT, inWords, type Locale, SKILL, TEAM } from '../kit.ts';
import { quoteSkill, reminderSkill, taught } from '../skills.ts';

export const [MILA, TOM] = [AGENT(1), AGENT(2)];
export const [QUOTE, REMINDER, REQUEST, NEWS] = [SKILL(1), SKILL(2), SKILL(3), SKILL(4)];
export const [SALES, WORKSHOP, AFTER] = [TEAM(1), TEAM(2), TEAM(3)];

export function people(locale: Locale) {
  const t = inWords(locale);
  const role = (name: string, by: string) => ({ name, who: by });
  const request = taught(
    REQUEST,
    t('Comprendre une demande', 'Understand a request'),
    t(
      'Quand un message demande un travail ou un prix.',
      'When a message asks for work or for a price.',
    ),
    t(
      [
        'Garder les mots du client pour dire ce qu’il veut.',
        'Relever les mesures, la quantité, le lieu et la date, seulement s’ils sont écrits.',
        'Regarder s’il est déjà client, et ce qui a été fait pour lui.',
        'Dire ce qui manque pour un devis : mesures, photo, accès, délai. Une question par ligne.',
        'Mettre à part ce qui presse : une date proche, quelque chose de cassé, une réclamation.',
      ],
      [
        'Keep the client’s own words to say what they want.',
        'Note the measures, the quantity, the place and the date, only when they are written.',
        'See whether they are a client already, and what was done for them.',
        'Say what is missing for a quote: measures, a picture, access, time. One question a line.',
        'Set apart what is urgent: a close date, something broken, a complaint.',
      ],
    ),
  );
  const news = taught(
    NEWS,
    t('Prendre des nouvelles', 'Ask how it goes'),
    t(
      'Quand le jour de rappeler un client livré est venu.',
      'When the day has come to call back a client who was served.',
    ),
    t(
      [
        'Relire ce qui a été livré, et quand.',
        'Écrire quatre lignes au plus : ce qui a été livré, et une seule question, simple.',
        'Si le client a déjà signalé un souci, en parler d’abord.',
        'Ne rien vendre dans ce message.',
      ],
      [
        'Read again what was delivered, and when.',
        'Write four lines at most: what was delivered, and a single, simple question.',
        'If the client already pointed out a problem, speak of it first.',
        'Sell nothing in this message.',
      ],
    ),
  );
  return {
    skills: [quoteSkill(QUOTE, locale), reminderSkill(REMINDER, locale), request, news],
    agents: [
      {
        key: 'mila',
        id: MILA,
        definition: {
          name: 'Mila',
          role: t('Range les demandes et suit les clients', 'Files requests and follows clients'),
          instructions: t(
            'Tu ranges et tu prépares. Tu ne promets jamais une date ni un prix : tu dis qu’une personne répondra.',
            'You file and you prepare. You never promise a date or a price: you say that a person will answer.',
          ),
          skills: [REQUEST, NEWS],
        },
      },
      {
        key: 'tom',
        id: TOM,
        definition: {
          name: 'Tom',
          role: t('Prépare devis et relances', 'Prepares quotes and reminders'),
          instructions: t(
            'Tu prépares, une personne décide. Tu prends les prix au Catalogue, jamais ailleurs. Tu ne touches pas à un devis accepté.',
            'You prepare, a person decides. You take prices from the Catalogue, never elsewhere. You do not touch an accepted quote.',
          ),
          skills: [QUOTE, REMINDER],
        },
      },
    ],
    teams: [
      {
        key: 'sales',
        id: SALES,
        definition: {
          name: t('Ventes', 'Sales'),
          purpose: t('Un devis juste, vite.', 'An accurate quote, quickly.'),
          lead: INSTALLER,
          members: [
            { kind: 'agent' as const, id: MILA },
            { kind: 'agent' as const, id: TOM },
          ],
          roles: [
            role(t('Décision', 'Decision'), INSTALLER),
            role(t('Demandes', 'Requests'), MILA),
            role(t('Devis', 'Quotes'), TOM),
          ],
        },
      },
      {
        key: 'workshop',
        id: WORKSHOP,
        definition: {
          name: t('Atelier', 'Workshop'),
          purpose: t('Livrer à la date promise.', 'Deliver on the promised date.'),
          lead: INSTALLER,
          members: [{ kind: 'agent' as const, id: TOM }],
          roles: [
            role(t('Responsable', 'In charge'), INSTALLER),
            role(t('Regard sur la semaine', 'Look at the week'), TOM),
          ],
        },
        when: { team: ['many'] },
      },
      {
        key: 'after',
        id: AFTER,
        definition: {
          name: t('Suivi des clients', 'Client care'),
          purpose: t(
            'Un client livré n’est pas un client perdu de vue.',
            'A client served is not a client lost sight of.',
          ),
          lead: INSTALLER,
          members: [{ kind: 'agent' as const, id: MILA }],
          roles: [
            role(t('Décision', 'Decision'), INSTALLER),
            role(t('Rappels', 'Call backs'), MILA),
          ],
        },
      },
    ],
  };
}
