import { ready } from '../../../apps/index.ts';
import type { CompanyModelInput } from '../../shape.ts';
import { inWords, is, type Locale, own } from '../kit.ts';
import { CLIENTS, parts, QUOTES } from './apps.ts';
import { QUOTE } from './people.ts';

/** Someone alone: their clients, their quotes, their invoices, and an agent that prepares. */
export function solo(locale: Locale): CompanyModelInput {
  const t = inWords(locale);
  const s = ready.SALES[locale];
  const { apps, accepted, alone, steps, ways, people } = parts(locale);
  const three = ['two', 'three'];
  return {
    suscito_company: 1,
    name: t('Je travaille seul', 'I work alone'),
    about: t(
      'Indépendant, consultant, créateur. Vos clients, vos devis, vos factures, et un agent qui prépare.',
      'Independent, consultant, maker. Your clients, your quotes, your invoices, and an agent that prepares.',
    ),
    icon: 'users',
    questions: [
      {
        key: 'sell',
        ask: t('Que vendez-vous ?', 'What do you sell?'),
        options: [
          { key: 'time', label: t('Du temps', 'Time') },
          { key: 'work', label: t('Des projets au forfait', 'Projects at a set price') },
          { key: 'goods', label: t('Des produits', 'Products') },
        ],
      },
      {
        key: 'come',
        ask: t('Comment les clients vous trouvent-ils ?', 'How do clients find you?'),
        options: [
          { key: 'mail', label: t('Ils écrivent', 'They write') },
          { key: 'word', label: t('On me recommande', 'I am recommended') },
          { key: 'form', label: t('Un formulaire', 'A form') },
        ],
      },
      {
        key: 'pay',
        ask: t('Comment êtes-vous payé ?', 'How are you paid?'),
        options: [
          { key: 'two', label: t('Avec un acompte', 'With a deposit') },
          { key: 'one', label: t('À la fin', 'At the end') },
          { key: 'three', label: t('En trois fois', 'In three parts') },
        ],
      },
      {
        key: 'who',
        ask: t('Travaillez-vous avec d’autres ?', 'Do you work with others?'),
        options: [
          { key: 'no', label: t('Non, seul', 'No, alone') },
          { key: 'yes', label: t('Parfois', 'Sometimes') },
        ],
      },
    ],
    path: [
      {
        what: t('Un message arrive', 'A message arrives'),
        who: '{iris}',
        when: { come: ['mail'] },
      },
      {
        what: t('Le formulaire est rempli', 'The form is filled in'),
        who: '{iris}',
        when: { come: ['form'] },
      },
      {
        what: t(
          'On vous recommande : vous notez la demande',
          'You are recommended: you note the request',
        ),
        who: '{me}',
        when: { come: ['word'] },
      },
      {
        what: t('Un devis est au brouillon', 'A quote is drafted'),
        who: '{iris}',
        when: { come: ['mail', 'form'] },
      },
      { what: t('Le devis est relu et envoyé', 'The quote is read and sent'), who: '{me}' },
      {
        what: t(
          'Accepté : un acompte de 30 % et un solde se préparent',
          'Accepted: a 30% deposit and a balance are prepared',
        ),
        who: alone,
        when: { pay: ['two'] },
      },
      {
        what: t('Accepté : trois factures se préparent', 'Accepted: three invoices are prepared'),
        who: alone,
        when: { pay: ['three'] },
      },
      {
        what: t('Accepté : la facture se prépare', 'Accepted: the invoice is prepared'),
        who: alone,
        when: { pay: ['one'] },
      },
      { what: t('Un projet s’ouvre', 'A project opens'), who: alone, when: { sell: ['work'] } },
      {
        what: t('Vos heures sont notées', 'Your hours are noted'),
        who: '{me}',
        when: { sell: ['time'] },
      },
      {
        what: t('Ce qui part du stock est noté', 'What leaves the stock is noted'),
        who: '{me}',
        when: { sell: ['goods'] },
      },
      {
        what: t('Un retard : une relance est prête', 'A late payment: a reminder is ready'),
        who: '{sol}',
        when: { pay: three },
      },
      {
        what: t('Un retard : une relance est prête', 'A late payment: a reminder is ready'),
        who: '{iris}',
        when: { pay: ['one'] },
      },
      {
        what: t('Payé : une recommandation est demandée', 'Paid: a recommendation is asked for'),
        who: '{iris}',
        when: { come: ['word'] },
      },
    ],
    ...people,
    apps,
    goals: [
      {
        key: 'signed',
        text: t(
          'Faire accepter cinq devis en trois mois',
          'Have five quotes accepted in three months',
        ),
        target: 5,
        unit: t('devis', 'quotes'),
        days: 90,
        count: {
          app: 'quotes',
          of: { model: QUOTES, of: 'count', where: [is('step', accepted)], good: [] },
        },
      },
      {
        key: 'hours',
        text: t(
          'Noter cent heures de travail en trois mois',
          'Note a hundred hours of work in three months',
        ),
        target: 100,
        unit: t('heures', 'hours'),
        days: 90,
        count: {
          app: 'hours',
          of: { model: own(1), of: 'sum', field: 'hours', since: 'day', where: [], good: [] },
        },
        when: { sell: ['time'] },
      },
      {
        key: 'delivered',
        text: t('Livrer trois projets en trois mois', 'Deliver three projects in three months'),
        target: 3,
        unit: t('projets', 'projects'),
        days: 90,
        count: {
          app: 'projects',
          of: { model: own(1), of: 'count', where: [is('step', steps[3]!)], good: [] },
        },
        when: { sell: ['work'] },
      },
    ],
    sample: [
      {
        key: 'client',
        app: 'quotes',
        model: CLIENTS,
        values: {
          title: t('Studio Nova (exemple)', 'Nova Studio (example)'),
          email: 'bonjour@nova.example',
        },
      },
      {
        key: 'quote',
        app: 'quotes',
        model: QUOTES,
        values: {
          title: t('Identité du studio (exemple)', 'Studio identity (example)'),
          client: { sample: 'client' },
          step: s.quoteSteps[0],
          until: { day: 30 },
          who: { me: true },
          lines: [
            { what: t('Journée de travail', 'Day of work'), quantity: 3, price: 450, rate: 20 },
            { what: t('Déplacement', 'Travel'), quantity: 1, price: 60, rate: 20 },
          ],
        },
      },
      {
        key: 'hour',
        app: 'hours',
        model: own(1),
        values: {
          title: t('Premier rendez-vous (exemple)', 'First meeting (example)'),
          client: { sample: 'client' },
          hours: 1.5,
          day: { day: 0 },
          who: { me: true },
        },
        when: { sell: ['time'] },
      },
      {
        key: 'project',
        app: 'projects',
        model: own(1),
        values: {
          title: t('Nouveau logo (exemple)', 'New logo (example)'),
          client: { sample: 'client' },
          step: steps[1],
          day: { day: 18 },
          who: { me: true },
        },
        when: { sell: ['work'] },
      },
      {
        key: 'product',
        app: 'goods',
        model: own(1),
        values: {
          title: t('Carnet cousu main (exemple)', 'Hand-sewn notebook (example)'),
          min: 10,
          price: 18,
        },
        when: { sell: ['goods'] },
      },
      {
        key: 'made',
        app: 'goods',
        model: own(2),
        values: {
          title: t('Fabriqués cette semaine (exemple)', 'Made this week (example)'),
          product: { sample: 'product' },
          way: ways[0],
          quantity: 12,
          day: { day: 0 },
        },
        when: { sell: ['goods'] },
      },
    ],
    first: [
      {
        key: 'client',
        title: t('Écrire votre premier client', 'Write down your first client'),
        say: t(
          'Un nom suffit. Une adresse e-mail sert à lui écrire.',
          'A name is enough. An email address is for writing to them.',
        ),
        to: { do: 'record', app: 'quotes', model: CLIENTS },
      },
      {
        key: 'paper',
        title: t(
          'Mettre votre nom et vos mentions sur le devis',
          'Put your name and your legal lines on the quote',
        ),
        say: t(
          'Logo, couleur, adresse, conditions de paiement',
          'Logo, colour, address, payment terms',
        ),
        to: { do: 'paper', app: 'quotes', model: QUOTES },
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
        key: 'mail',
        title: t('Relier votre boîte mail', 'Connect your mailbox'),
        say: t(
          'Vos messages arrivent ici. Rien ne part sans vous.',
          'Your messages arrive here. Nothing leaves without you.',
        ),
        to: { do: 'mail' },
        when: { come: ['mail'] },
      },
      {
        key: 'form',
        title: t('Ouvrir votre formulaire', 'Open your form'),
        say: t(
          'Choisissez ce qui est demandé, puis envoyez son lien.',
          'Choose what is asked, then send its link.',
        ),
        to: { do: 'form', app: 'requests' },
        when: { come: ['form'] },
      },
      {
        key: 'skill',
        title: t('Dire à {iris} comment vous faites', 'Tell {iris} how you work'),
        say: t(
          'Sa méthode pour un devis : changez ce qui n’est pas votre façon.',
          'The method for a quote: change what is not your way.',
        ),
        to: { do: 'skill', agent: 'iris', skill: QUOTE },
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
