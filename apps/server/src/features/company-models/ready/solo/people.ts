import { INSTALLER } from '../../../apps/index.ts';
import { AGENT, inWords, type Locale, SKILL, TEAM } from '../kit.ts';
import { quoteSkill, reminderSkill } from '../skills.ts';

export const [IRIS, SOL, PARTNERS] = [AGENT(1), AGENT(2), TEAM(1)];
export const [QUOTE, REMINDER] = [SKILL(1), SKILL(2)];

export function people(locale: Locale) {
  const t = inWords(locale);

  return {
    skills: [quoteSkill(QUOTE, locale), reminderSkill(REMINDER, locale)],
    agents: [
      {
        key: 'iris',
        id: IRIS,
        definition: {
          name: 'Iris',
          role: t('Range les demandes et prépare les devis', 'Files requests and prepares quotes'),
          instructions: t(
            'Tu prépares, la personne décide. Aucun prix, aucune date et aucune promesse qui ne soit écrite dans les fiches ou dans la demande. Ce qui manque, tu le dis.',
            'You prepare, the person decides. No price, no date and no promise that is not written in the records or in the request. What is missing, you say.',
          ),
          skills: [QUOTE, REMINDER],
        },
      },
      {
        key: 'sol',
        id: SOL,
        definition: {
          name: 'Sol',
          role: t('Prépare les relances', 'Prepares the reminders'),
          instructions: t(
            'Tu relis les factures et tu prépares les relances. Tu ne changes aucun montant et aucune date.',
            'You read the invoices and prepare the reminders. You change no amount and no date.',
          ),
          skills: [REMINDER],
        },
        when: { pay: ['two', 'three'] },
      },
    ],
    teams: [
      {
        key: 'partners',
        id: PARTNERS,
        definition: {
          name: t('Partenaires', 'Partners'),
          purpose: t(
            'Les indépendants avec qui vous partagez un travail. Ils voient ce travail, jamais vos devis ni vos factures.',
            'The independents you share a piece of work with. They see that work, never your quotes nor your invoices.',
          ),
          lead: INSTALLER,
          members: [{ kind: 'agent' as const, id: IRIS }],
          roles: [
            { name: t('Décision', 'Decision'), who: INSTALLER },
            { name: t('Préparation', 'Preparation'), who: IRIS },
          ],
        },
        when: { who: ['yes'] },
      },
    ],
  };
}
