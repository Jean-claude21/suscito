import type { CompanyModelInput } from '../../shape.ts';
import { inWords, is, type Locale, own } from '../kit.ts';
import { parts, SIZES, type Size } from './apps.ts';
import { ENROL } from './people.ts';

/** An association that cooks and brings meals: nobody buys, nobody pays. */
export function meals(locale: Locale): CompanyModelInput {
  const t = inWords(locale);
  const {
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
  } = parts(locale);
  const option = (key: string, fr: string, en: string) => ({ key, label: t(fr, en) });
  return {
    suscito_company: 1,
    name: t('Une association de repas', 'A meals association'),
    about: t(
      'Des repas préparés et portés chaque semaine : personnes servies, menus, denrées, tournées, bénévoles.',
      'Meals cooked and brought every week: people served, menus, food, rounds, volunteers.',
    ),
    icon: 'users',
    questions: [
      {
        key: 'size',
        ask: t('Combien de repas par semaine ?', 'How many meals a week?'),
        options: [
          option('s', 'Moins de 50', 'Fewer than 50'),
          option('m', 'De 50 à 200', '50 to 200'),
          option('l', 'Plus de 200', 'More than 200'),
        ],
      },
      {
        key: 'cook',
        ask: t('Qui cuisine ?', 'Who cooks?'),
        options: [
          option('vol', 'Des bénévoles', 'Volunteers'),
          option('pro', 'Un traiteur', 'A caterer'),
        ],
      },
      {
        key: 'where',
        ask: t('Où sont-ils servis ?', 'Where are they served?'),
        options: [
          option('home', 'À domicile', 'At home'),
          option('here', 'Sur place', 'Here'),
          option('both', 'Les deux', 'Both'),
        ],
      },
      {
        key: 'food',
        ask: t('D’où viennent les denrées ?', 'Where does the food come from?'),
        options: [
          option('gift', 'Des dons', 'Gifts'),
          option('buy', 'Des achats', 'Purchases'),
          option('mix', 'Les deux', 'Both'),
        ],
      },
    ],
    path: [
      {
        what: t('Une personne s’inscrit', 'A person enrols'),
        who: t('Elle, ou l’accueil', 'They do, or the welcome team'),
      },
      { what: t('Ce qui manque est signalé', 'What is missing is pointed out'), who: '{noe}' },
      {
        what: t('L’inscription est confirmée', 'The enrolment is confirmed'),
        who: t('L’accueil', 'The welcome team'),
      },
      { what: t('Le menu est choisi', 'The menu is chosen'), who: t('La cuisine', 'The kitchen') },
      { what: t('Les régimes sont comparés', 'Diets are compared'), who: '{lou}' },
      { what: t('Les denrées sont listées', 'The food is listed'), who: alone },
      {
        what: t('Un don arrive : un merci est prêt', 'A gift arrives: thanks are ready'),
        who: '{noe}',
        when: given,
      },
      {
        what: t('Ce qui manque est acheté', 'What is missing is bought'),
        who: t('La cuisine', 'The kitchen'),
        when: { food: ['buy', 'mix'] },
      },
      {
        what: t('Le repas est cuisiné', 'The meal is cooked'),
        who: t('Des bénévoles', 'Volunteers'),
        when: { cook: ['vol'] },
      },
      {
        what: t('Le repas est livré', 'The meal is delivered'),
        who: t('Le traiteur', 'The caterer'),
        when: { cook: ['pro'] },
      },
      {
        what: t('L’ordre des portes est proposé', 'The order of the doors is proposed'),
        who: '{lou}',
        when: brought,
      },
      {
        what: t('Le repas est porté', 'The meal is brought'),
        who: t('La livraison', 'The delivery team'),
        when: brought,
      },
      {
        what: t('Le repas est servi sur place', 'The meal is served here'),
        who: t('L’accueil', 'The welcome team'),
        when: { where: ['here', 'both'] },
      },
    ],
    ...people,
    apps,
    goals: [
      ...(Object.keys(SIZES) as Size[]).map((size) => ({
        key: `served-${size}`,
        text: t(
          `Servir ${SIZES[size][1]} repas en six mois`,
          `Serve ${SIZES[size][1]} meals in six months`,
        ),
        target: SIZES[size][1],
        unit: t('repas', 'meals'),
        days: 182,
        count: {
          app: 'meals',
          of: {
            model: own(2),
            of: 'sum' as const,
            field: 'portions',
            since: 'day',
            where: [is('step', served!)],
            good: [],
          },
        },
        when: { size: [size] },
      })),
      {
        key: 'regulars',
        team: 'welcome',
        text: t('Réunir vingt bénévoles réguliers', 'Bring together twenty regular volunteers'),
        target: 20,
        unit: t('bénévoles', 'volunteers'),
        days: 182,
        count: {
          app: 'volunteers',
          of: { model: own(1), of: 'count', where: [is('kind', kinds[0]!)], good: [] },
        },
        when: { cook: ['vol'] },
      },
    ],
    sample: [
      {
        key: 'first',
        app: 'meals',
        model: own(1),
        values: {
          title: t('Madame Perrin (exemple)', 'Mrs Perrin (example)'),
          step: enrolled,
          diet: t('Sans sel', 'No salt'),
          address: t('12 rue des Aulnes', '12 Alder Street'),
          who: { me: true },
        },
      },
      {
        key: 'second',
        app: 'meals',
        model: own(1),
        values: {
          title: t('Monsieur Diallo (exemple)', 'Mr Diallo (example)'),
          step: asks,
          diet: t('Sans porc', 'No pork'),
          who: { me: true },
        },
      },
      {
        key: 'menu',
        app: 'meals',
        model: own(2),
        values: {
          title: t('Gratin de courge et lentilles (exemple)', 'Squash and lentil bake (example)'),
          step: proposed,
          day: { day: 2 },
          who: { me: true },
          needs: [
            { what: t('Courges', 'Squash'), quantity: 20, unit: 'kg' },
            { what: t('Lentilles', 'Lentils'), quantity: 6, unit: 'kg' },
          ],
        },
      },
      {
        key: 'need',
        app: 'needs',
        model: own(1),
        values: {
          title: t('Pain (exemple)', 'Bread (example)'),
          step: promised,
          quantity: 12,
          from: t('Boulangerie des Aulnes', 'Alder Bakery'),
          day: { day: 2 },
          menu: { sample: 'menu' },
        },
      },
      {
        key: 'round',
        app: 'rounds',
        model: own(1),
        values: {
          title: t('Quartier de la gare (exemple)', 'Around the station (example)'),
          step: toPrepare,
          day: { day: 2 },
          who: { me: true },
        },
        when: brought,
      },
      {
        key: 'helper',
        app: 'volunteers',
        model: own(1),
        values: {
          title: t('Jeanne Roux (exemple)', 'Jeanne Roux (example)'),
          helps: [t('La cuisine', 'Cooking')],
          kind: kinds[0],
          day: { day: 2 },
        },
        when: { cook: ['vol'] },
      },
      {
        key: 'gift',
        app: 'gifts',
        model: own(1),
        values: {
          title: t('Courges, 20 kg (exemple)', 'Squash, 20 kg (example)'),
          step: promised,
          from: t('Ferme des Aulnes', 'Alder Farm'),
          day: { day: 1 },
        },
        when: given,
      },
    ],
    first: [
      {
        key: 'person',
        title: t('Inscrire une première personne', 'Enrol a first person'),
        say: t('Son nom, et ce qu’elle ne peut pas manger', 'Their name, and what they cannot eat'),
        to: { do: 'record', app: 'meals', model: own(1) },
      },
      {
        key: 'menu',
        title: t('Écrire le menu de la semaine', 'Write the menu of the week'),
        say: t(
          'Une fois choisi, il donne la liste des denrées.',
          'Once chosen, it gives the list of food.',
        ),
        to: { do: 'record', app: 'meals', model: own(2) },
      },
      {
        key: 'access',
        title: t('Choisir qui voit les personnes servies', 'Choose who sees the people served'),
        say: t(
          'Une adresse et un régime ne regardent que ceux qui en ont besoin.',
          'An address and a diet concern only those who need them.',
        ),
        to: { do: 'access', app: 'meals' },
      },
      {
        key: 'machine',
        title: t(
          'Relier l’ordinateur où vos agents travaillent',
          'Connect the computer your agents work on',
        ),
        say: t('Sans lui, un agent attend.', 'Without it, an agent waits.'),
        to: { do: 'machine' },
      },
      {
        key: 'skill',
        title: t('Dire à {noe} comment vous faites', 'Tell {noe} how you work'),
        say: t(
          'Sa méthode pour une inscription : changez ce qui n’est pas votre façon.',
          'The method for an enrolment: change what is not your way.',
        ),
        to: { do: 'skill', agent: 'noe', skill: ENROL },
      },
      {
        key: 'goals',
        title: t('Regarder vos objectifs', 'Look at your goals'),
        say: t(
          'Changez un nombre s’il ne vous va pas.',
          'Change a number if it does not suit you.',
        ),
        to: { do: 'goals' },
      },
    ],
  };
}
