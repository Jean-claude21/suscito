import type { CompanyModelInput } from '../../shape.ts';
import {
  auto,
  by,
  comes,
  date,
  guest,
  inWords,
  light,
  link,
  type Light,
  type Locale,
  long,
  number,
  type Opened,
  own,
  step,
  text,
  title,
  who,
} from '../kit.ts';
import { NOE, LOU, WELCOME, KITCHEN, ROUNDS, people as whoIsThere } from './people.ts';
import { help } from './help.ts';
import { words } from './words.ts';

export const SIZES = { s: [20, 1000], m: [60, 3000], l: [150, 6500] } as const;
export type Size = keyof typeof SIZES;

/** Its applications, and the words they share with the rest of the model. */
export function parts(locale: Locale) {
  const t = inWords(locale);
  const {
    stepName,
    followed,
    alone,
    asks,
    enrolled,
    pause,
    proposed,
    chosen,
    served,
    toFind,
    promised,
    received,
    toPrepare,
    onWay,
    delivered,
    kinds,
    names,
  } = words(locale);
  const people = whoIsThere(locale);
  const app = (a: Light, opened: Opened) => light(a, people, opened, locale);

  const served_ = (size: Size, both: boolean) =>
    app(
      {
        name: t('Repas', 'Meals'),
        about: t(
          'Qui est servi, ce qu’il peut manger, et ce qui est cuisiné.',
          'Who is served, what they can eat, and what is cooked.',
        ),
        icon: 'calendar',
        holder: NOE,
        tables: [
          {
            name: names.people,
            about: t(
              'Chaque personne, son régime et où la servir.',
              'Each person, their diet and where to serve them.',
            ),
            fields: [
              title(t('Nom', 'Name')),
              step(stepName, [asks!, enrolled!, pause!]),
              text('phone', t('Téléphone', 'Phone'), { format: 'phone' }),
              long('address', t('Adresse', 'Address')),
              long('diet', t('Ce qu’elle ne peut pas manger', 'What they cannot eat')),
              ...(both
                ? [
                    {
                      kind: 'choice' as const,
                      key: 'place',
                      label: t('Servie', 'Served'),
                      options: t(['À domicile', 'Sur place'], ['At home', 'Here']),
                    },
                  ]
                : []),
              who(followed),
            ],
          },
          {
            name: names.menus,
            about: t(
              'Ce qui sera servi, jour par jour, et ce qu’il faut pour le cuisiner.',
              'What will be served, day by day, and what it takes to cook it.',
            ),
            fields: [
              title(t('Plat', 'Dish')),
              step(stepName, [proposed!, chosen!, served!]),
              date('day', t('Servi le', 'Served on')),
              number('portions', t('Repas prévus', 'Meals planned'), {
                min: 0,
                start: { value: SIZES[size][0] },
              }),
              who(t('Cuisiné par', 'Cooked by')),
              {
                kind: 'lines',
                key: 'needs',
                label: t('Ce qu’il faut', 'What it takes'),
                columns: [
                  { kind: 'text', key: 'what', label: t('Denrée', 'Food'), required: true },
                  { kind: 'number', key: 'quantity', label: t('Quantité', 'Quantity'), min: 0 },
                  { kind: 'text', key: 'unit', label: t('Unité', 'Unit') },
                ],
              },
            ],
          },
        ],
        steps: [
          by(NOE, {
            name: t('Vérifier une inscription', 'Check an enrolment'),
            purpose: t(
              'Une personne demande à être servie. Lire sa fiche. Dire ce qui manque pour la servir sans risque : régime ou allergie non dits, adresse incomplète, pas de téléphone. Dire si une autre fiche semble être la même personne. Ne rien inventer, n’écrire à personne, ne pas changer son étape : une personne de l’accueil confirme.',
              'A person asks to be served. Read their record. Say what is missing to serve them safely: a diet or an allergy not told, an incomplete address, no phone. Say whether another record seems to be the same person. Invent nothing, write to nobody, do not change their step: someone from the welcome team confirms.',
            ),
            wake: comes(own(1), asks!),
            fact: 'enrolment_checked',
            gives: t('Ce qui manque avant de la servir', 'What is missing before serving them'),
            review: true,
            team: WELCOME,
          }),
          by(LOU, {
            name: t('Vérifier le menu', 'Check the menu'),
            purpose: t(
              'Un menu vient d’être choisi. Lire ce qu’il demande et ce que les personnes inscrites ne peuvent pas manger. Dire pour combien de personnes il faut autre chose, et à cause de quoi, sans nommer de maladie. Dire si une quantité paraît trop faible pour le nombre de repas prévus. Ne rien changer.',
              'A menu has just been chosen. Read what it takes and what the enrolled people cannot eat. Say for how many people something else is needed, and because of what, naming no illness. Say whether a quantity looks too small for the number of meals planned. Change nothing.',
            ),
            wake: comes(own(2), chosen!),
            fact: 'menu_checked',
            gives: t('Ce qui ne va pas pour tous', 'What does not suit everyone'),
            team: KITCHEN,
          }),
        ],
        asks: [
          [
            t('Dire ce qu’il faut prévoir', 'Say what to plan for'),
            t(
              'Combien de personnes sont inscrites, et combien ne peuvent pas manger la même chose que les autres ?',
              'How many people are enrolled, and how many cannot eat the same as the others?',
            ),
            0,
          ],
          [
            t('Proposer trois menus', 'Propose three menus'),
            t(
              'Propose trois plats pour la semaine, qui conviennent au plus grand nombre, avec ce qu’il faut. Attends mon accord avant d’écrire.',
              'Propose three dishes for the week that suit as many as possible, with what they take. Wait for my agreement before you write.',
            ),
            1,
          ],
        ],
        pages: [
          { name: t('Menus', 'Menus'), aim: 'calendar', table: 1 },
          { name: t('Du menu à la table', 'From menu to table'), aim: 'steps', table: 1 },
          { name: t('Personnes', 'People'), aim: 'steps', table: 0 },
          { name: t('Inscription', 'Enrolment'), aim: 'form', table: 0 },
        ],
      },
      {
        [WELCOME]: { [own(1)]: 'write', [own(2)]: 'read' },
        [KITCHEN]: { [own(1)]: 'read', [own(2)]: 'write' },
        [ROUNDS]: 'read',
      },
    );

  /** What the other applications read here. */
  const menu = {
    id: guest(1),
    name: names.menus,
    fields: [
      title(t('Plat', 'Dish')),
      step(stepName, [proposed!, chosen!, served!]),
      date('day', t('Servi le', 'Served on')),
      {
        kind: 'lines' as const,
        key: 'needs',
        label: t('Ce qu’il faut', 'What it takes'),
        columns: [
          { kind: 'text' as const, key: 'what', label: t('Denrée', 'Food') },
          { kind: 'number' as const, key: 'quantity', label: t('Quantité', 'Quantity') },
          { kind: 'text' as const, key: 'unit', label: t('Unité', 'Unit') },
        ],
      },
    ],
  };
  const ofMenu = { [guest(1)]: { app: 'meals', model: own(2) } };

  const needs = (bought: boolean) =>
    app(
      {
        name: t('Denrées', 'Food'),
        about: t(
          'Ce qu’il faut réunir pour chaque menu, et d’où cela vient.',
          'What to gather for each menu, and where it comes from.',
        ),
        icon: 'box',
        holder: LOU,
        tables: [
          {
            name: names.needs,
            about: t(
              'Une ligne de menu devient une denrée à trouver, dès qu’il est choisi.',
              'A line of a menu becomes something to find, as soon as it is chosen.',
            ),
            fields: [
              title(t('Denrée', 'Food')),
              step(stepName, [toFind!, promised!, received!]),
              number('quantity', t('Quantité', 'Quantity'), { min: 0 }),
              text('unit', t('Unité', 'Unit')),
              text('from', t('Donnée ou vendue par', 'Given or sold by')),
              ...(bought
                ? [{ kind: 'money' as const, key: 'price', label: t('Prix payé', 'Price paid') }]
                : []),
              date('day', t('Pour le', 'For')),
              who(followed),
              link('menu', t('Menu', 'Menu'), guest(1)),
            ],
          },
        ],
        guests: [menu],
        steps: [
          auto(t('Lister les denrées', 'List the food'), 'food_listed', comes(guest(1), chosen!), {
            kind: 'make',
            model: own(1),
            each: { lines: 'needs' },
            values: {
              title: { column: 'what' },
              quantity: { column: 'quantity' },
              unit: { column: 'unit' },
              day: { read: 'day' },
              menu: { self: true },
            },
          }),
          by(LOU, {
            name: t('Dire ce qui manque', 'Say what is missing'),
            purpose: t(
              'Lire les Denrées à réunir des sept prochains jours. Dire ce qui n’est ni promis ni reçu, pour quel menu et pour quel jour. Ne rien commander et ne rien changer. S’il ne manque rien, le dire en une phrase.',
              'Read the food to gather for the next seven days. Say what is neither promised nor received, for which menu and which day. Order nothing and change nothing. If nothing is missing, say so in one sentence.',
            ),
            wake: { start: { on: 'time', every: 'week', days: [1], hour: 8, zone: 'UTC' } },
            fact: 'food_reviewed',
            gives: t('Ce qui manque, et pour quand', 'What is missing, and for when'),
            team: KITCHEN,
          }),
        ],
        asks: [
          [
            t('Regrouper ce qu’il faut', 'Group what is needed'),
            t(
              'Regroupe ce qui reste à trouver cette semaine, en additionnant ce qui est pareil.',
              'Group what is left to find this week, adding up what is the same.',
            ),
            0,
          ],
        ],
        pages: [
          { name: t('Denrées', 'Food'), aim: 'steps', table: 0 },
          { name: t('Calendrier', 'Calendar'), aim: 'calendar', table: 0 },
        ],
      },
      { [KITCHEN]: 'write' },
    );

  const rounds = app(
    {
      name: t('Tournées', 'Rounds'),
      about: t('Qui porte quoi, à qui et quel jour.', 'Who brings what, to whom and on which day.'),
      icon: 'map',
      holder: LOU,
      tables: [
        {
          name: t('Les tournées', 'The rounds'),
          about: t(
            'Une par menu choisi, à partager si elle est longue.',
            'One for each menu chosen, to split when it is long.',
          ),
          fields: [
            title(t('Tournée', 'Round')),
            step(stepName, [toPrepare!, onWay!, delivered!]),
            date('day', t('Le', 'On')),
            who(t('Portée par', 'Carried by')),
            long('places', t('Chez qui, dans l’ordre', 'To whom, in order')),
            link('menu', t('Menu', 'Menu'), guest(1)),
          ],
        },
      ],
      guests: [menu],
      steps: [
        auto(
          t('Préparer la tournée', 'Prepare the round'),
          'round_ready',
          comes(guest(1), chosen!),
          {
            kind: 'make',
            model: own(1),
            values: { title: { read: 'title' }, day: { read: 'day' }, menu: { self: true } },
          },
        ),
        by(LOU, {
          name: t('Proposer l’ordre des portes', 'Propose the order of the doors'),
          purpose: t(
            'Lire les Personnes servies qui sont inscrites et servies à domicile. Écrire dans la tournée leurs noms et leurs adresses, dans un ordre qui évite les allers-retours. Une adresse incomplète se met à part, et se dit. N’envoyer cette liste à personne.',
            'Read the people served who are enrolled and served at home. Write their names and addresses in the round, in an order that avoids going back and forth. An incomplete address is set apart, and said. Send this list to nobody.',
          ),
          wake: { facts: ['round_ready'] },
          fact: 'round_planned',
          gives: t('Combien de portes, et ce qui ne va pas', 'How many doors, and what is wrong'),
          team: ROUNDS,
        }),
      ],
      asks: [
        [
          t('Partager une tournée', 'Split a round'),
          t(
            'Partage cette tournée en deux, à peu près égales. Attends mon accord avant d’écrire.',
            'Split this round in two, about equal. Wait for my agreement before you write.',
          ),
          0,
        ],
      ],
      pages: [
        { name: t('Tournées', 'Rounds'), aim: 'steps', table: 0 },
        { name: t('Calendrier', 'Calendar'), aim: 'calendar', table: 0 },
      ],
    },
    { [ROUNDS]: 'write' },
  );

  const { volunteers, gifts } = help(locale);
  const [brought, given] = [{ where: ['home', 'both'] }, { food: ['gift', 'mix'] }];
  const apps: CompanyModelInput['apps'] = [
    ...(Object.keys(SIZES) as Size[]).flatMap((size) =>
      [true, false].map((both) => ({
        key: 'meals',
        file: served_(size, both),
        when: { size: [size], where: both ? ['both'] : ['home', 'here'] },
      })),
    ),
    ...[true, false].map((bought) => ({
      key: 'needs',
      file: needs(bought),
      guests: ofMenu,
      when: { food: bought ? ['buy', 'mix'] : ['gift'] },
    })),
    { key: 'rounds', file: rounds, guests: ofMenu, when: brought },
    { key: 'volunteers', file: volunteers, when: { cook: ['vol'] } },
    {
      key: 'gifts',
      file: gifts,
      guests: { [guest(1)]: { app: 'needs', model: own(1) } },
      when: given,
    },
  ];
  return {
    apps,
    alone,
    enrolled,
    asks,
    proposed,
    promised,
    served,
    toPrepare,
    kinds,
    brought,
    given,
    people,
  };
}
