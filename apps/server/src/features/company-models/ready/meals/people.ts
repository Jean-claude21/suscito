import { INSTALLER } from '../../../apps/index.ts';
import { AGENT, inWords, type Locale, TEAM } from '../kit.ts';

export const [NOE, LOU] = [AGENT(1), AGENT(2)];
export const [WELCOME, KITCHEN, ROUNDS] = [TEAM(1), TEAM(2), TEAM(3)];

export function people(locale: Locale) {
  const t = inWords(locale);
  const role = (name: string, by: string) => ({ name, who: by });
  return {
    agents: [
      {
        key: 'noe',
        id: NOE,
        definition: {
          name: t('Noé', 'Noah'),
          role: t('Range les inscriptions', 'Files the enrolments'),
          instructions: t(
            'Tu ranges et tu signales. Un régime, une adresse ou un téléphone ne sort jamais d’ici : tu ne les écris dans aucun message. Tu ne décides pas qui est servi.',
            'You file and you point things out. A diet, an address or a phone number never leaves this place: you write them in no message. You do not decide who is served.',
          ),
        },
      },
      {
        key: 'lou',
        id: LOU,
        definition: {
          name: 'Lou',
          role: t('Prépare les quantités et les tournées', 'Prepares quantities and rounds'),
          instructions: t(
            'Tu calcules et tu proposes. Tu ne commandes rien et tu n’écris à personne au-dehors.',
            'You work out and propose. You order nothing and write to nobody outside.',
          ),
          rights: { send_message: 'never' as const },
        },
      },
    ],
    teams: [
      {
        key: 'welcome',
        id: WELCOME,
        definition: {
          name: t('Accueil', 'Welcome'),
          purpose: t(
            'Connaître chaque personne servie, et ce qu’elle peut manger.',
            'Know each person served, and what they can eat.',
          ),
          lead: INSTALLER,
          members: [{ kind: 'agent' as const, id: NOE }],
          roles: [
            role(t('Responsable', 'In charge'), INSTALLER),
            role(t('Inscriptions', 'Enrolments'), NOE),
          ],
        },
      },
      {
        key: 'kitchen',
        id: KITCHEN,
        definition: {
          name: t('Cuisine', 'Kitchen'),
          purpose: t(
            'Un repas adapté à chacun, prêt à l’heure.',
            'A meal that suits each one, ready on time.',
          ),
          lead: INSTALLER,
          members: [{ kind: 'agent' as const, id: LOU }],
          roles: [
            role(t('Responsable', 'In charge'), INSTALLER),
            role(t('Listes et quantités', 'Lists and quantities'), LOU),
          ],
        },
      },
      {
        key: 'rounds',
        id: ROUNDS,
        definition: {
          name: t('Livraison', 'Delivery'),
          purpose: t('Chaque repas arrive à la bonne porte.', 'Each meal reaches the right door.'),
          lead: INSTALLER,
          members: [{ kind: 'agent' as const, id: LOU }],
          roles: [
            role(t('Responsable', 'In charge'), INSTALLER),
            role(t('Tournées', 'Rounds'), LOU),
          ],
        },
        when: { where: ['home', 'both'] },
      },
    ],
  };
}
