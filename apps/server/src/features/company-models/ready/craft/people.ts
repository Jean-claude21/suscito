import { INSTALLER } from '../../../apps/index.ts';
import { AGENT, inWords, type Locale, TEAM } from '../kit.ts';

export const [MILA, TOM] = [AGENT(1), AGENT(2)];
export const [SALES, WORKSHOP, AFTER] = [TEAM(1), TEAM(2), TEAM(3)];

export function people(locale: Locale) {
  const t = inWords(locale);
  const role = (name: string, by: string) => ({ name, who: by });
  return {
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
