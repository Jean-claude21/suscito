import { INSTALLER } from '../../../apps/index.ts';
import { AGENT, inWords, type Locale, SKILL, TEAM } from '../kit.ts';
import { taught } from '../skills.ts';

export const [NOE, LOU] = [AGENT(1), AGENT(2)];
export const [ENROL, AMOUNTS, ROUND] = [SKILL(1), SKILL(2), SKILL(3)];
export const [WELCOME, KITCHEN, ROUNDS] = [TEAM(1), TEAM(2), TEAM(3)];

export function people(locale: Locale) {
  const t = inWords(locale);
  const role = (name: string, by: string) => ({ name, who: by });
  const enrol = taught(
    ENROL,
    t('Vérifier une inscription', 'Check an enrolment'),
    t('Quand une personne demande à être servie.', 'When a person asks to be served.'),
    t(
      [
        'Lire la fiche en entier avant de dire quoi que ce soit.',
        'Commencer par ce qui touche à la santé : une allergie ou un régime dont rien n’est dit.',
        'Vérifier l’adresse, puis le téléphone.',
        'Chercher une autre fiche au même nom, ou au même téléphone.',
        'Dire ce qui manque, une chose par ligne, dans l’ordre où il faut le demander.',
      ],
      [
        'Read the whole record before saying anything.',
        'Begin with what touches health: an allergy or a diet of which nothing is said.',
        'Check the address, then the phone number.',
        'Look for another record with the same name, or the same phone number.',
        'Say what is missing, one thing a line, in the order it has to be asked.',
      ],
    ),
  );
  const amounts = taught(
    AMOUNTS,
    t('Calculer les quantités', 'Work out the quantities'),
    t(
      'Avant de dire ce qu’il faut pour un menu, ou ce qui manque.',
      'Before saying what a menu takes, or what is missing.',
    ),
    t(
      [
        'Partir du nombre de repas prévus, pas du nombre de personnes inscrites.',
        'Compter à part ceux qui mangent autre chose.',
        'Retirer ce qui est déjà promis ou reçu.',
        'Donner chaque quantité avec son unité, et dire comment elle est trouvée.',
      ],
      [
        'Start from the number of meals planned, not from the number of people enrolled.',
        'Count apart those who eat something else.',
        'Take away what is promised or received already.',
        'Give each quantity with its unit, and say how it was found.',
      ],
    ),
  );
  const round = taught(
    ROUND,
    t('Ordonner une tournée', 'Order a round'),
    t('Quand une tournée est à préparer.', 'When a round is to be prepared.'),
    t(
      [
        'Regrouper les adresses d’une même rue, puis d’un même quartier.',
        'Ne jamais deviner une adresse : celle qui est incomplète se met à part.',
        'Écrire un nom et une adresse par ligne, dans l’ordre.',
        'Finir par le nombre de portes.',
      ],
      [
        'Group the addresses of the same street, then of the same neighbourhood.',
        'Never guess an address: an incomplete one is set apart.',
        'Write one name and one address a line, in order.',
        'End with the number of doors.',
      ],
    ),
  );
  return {
    skills: [enrol, amounts, round],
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
          skills: [ENROL],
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
          skills: [AMOUNTS, ROUND],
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
