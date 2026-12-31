import { ready } from '../../../apps/index.ts';
import type { CompanyModelInput } from '../../shape.ts';
import { inWords, is, type Locale, own, salesTable } from '../kit.ts';
import { CLIENTS, ORDERS, parts, QUOTES } from './apps.ts';
import { QUOTE } from './people.ts';

/** A workshop, a repairer, a fitter: from the first message to the payment, and after. */
export function craft(locale: Locale): CompanyModelInput {
  const t = inWords(locale);
  const s = ready.SALES[locale];
  const m = ready.MAKING[locale];
  const { apps, alone, delivered, calls, people } = parts(locale);
  const option = (key: string, fr: string, en: string) => ({ key, label: t(fr, en) });
  return {
    suscito_company: 1,
    name: t('Un atelier ou un artisan', 'A workshop or a craftsperson'),
    about: t(
      'Du premier message au paiement : devis, commandes, fournitures, livraison et suivi.',
      'From the first message to the payment: quotes, orders, supplies, delivery and follow-up.',
    ),
    icon: 'box',
    questions: [
      {
        key: 'do',
        ask: t('Que faites-vous surtout ?', 'What do you mostly do?'),
        options: [
          option('make', 'Fabriquer', 'Make'),
          option('fix', 'Réparer', 'Repair'),
          option('set', 'Installer chez le client', 'Fit at the client’s'),
        ],
      },
      {
        key: 'stock',
        ask: t('Gardez-vous des fournitures ?', 'Do you keep supplies?'),
        options: [
          option('yes', 'Oui, en stock', 'Yes, in stock'),
          option('no', 'Non, achetées à la demande', 'No, bought on demand'),
        ],
      },
      {
        key: 'pay',
        ask: t('Comment êtes-vous payé ?', 'How are you paid?'),
        options: [
          option('two', 'Avec un acompte', 'With a deposit'),
          option('one', 'À la fin', 'At the end'),
          option('three', 'En trois fois', 'In three parts'),
        ],
      },
      {
        key: 'team',
        ask: t('Combien êtes-vous ?', 'How many are you?'),
        options: [option('few', 'De 2 à 5', '2 to 5'), option('many', 'Plus de 5', 'More than 5')],
      },
    ],
    path: [
      {
        what: t('Un message arrive : une affaire s’ouvre', 'A message arrives: a deal opens'),
        who: '{mila}',
      },
      {
        what: t(
          'Le devis se remplit avec le Catalogue',
          'The quote is filled in from the Catalogue',
        ),
        who: '{tom}',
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
      {
        what: t('La commande s’ouvre, le stock est réservé', 'The order opens, stock is reserved'),
        who: alone,
        when: { stock: ['yes'] },
      },
      {
        what: t(
          'La commande s’ouvre, puis ses achats sont listés',
          'The order opens, then what to buy is listed',
        ),
        who: alone,
        when: { stock: ['no'] },
      },
      {
        what: t('L’ouvrage est fabriqué', 'The piece is made'),
        who: t('L’atelier', 'The workshop'),
        when: { do: ['make'] },
      },
      {
        what: t('L’objet est réparé', 'The object is repaired'),
        who: t('L’atelier', 'The workshop'),
        when: { do: ['fix'] },
      },
      {
        what: t('Le chantier est fait chez le client', 'The site is done at the client’s'),
        who: t('L’équipe', 'The team'),
        when: { do: ['set'] },
      },
      {
        what: t(
          'Un retard de paiement : une relance est prête',
          'A late payment: a reminder is ready',
        ),
        who: '{tom}',
      },
      {
        what: t(
          'Un mois après : des nouvelles sont demandées',
          'A month later: we ask how it goes',
        ),
        who: '{mila}',
      },
    ],
    ...people,
    apps,
    goals: [
      {
        key: 'accepted',
        team: 'sales',
        text: t(
          'Faire accepter dix devis en trois mois',
          'Have ten quotes accepted in three months',
        ),
        target: 10,
        unit: t('devis', 'quotes'),
        days: 90,
        count: {
          app: 'sales',
          of: { model: QUOTES, of: 'count', where: [is('step', s.quoteSteps[2])], good: [] },
        },
      },
      {
        key: 'called',
        team: 'after',
        text: t(
          'Prendre des nouvelles de chaque client livré',
          'Ask every client served how it goes',
        ),
        target: 100,
        unit: t('% des rappels venus à leur jour', '% of the call backs that are due'),
        days: 182,
        count: {
          app: 'after',
          of: {
            model: own(1),
            of: 'share',
            where: [{ field: 'day', is: 'until', value: 'today' }],
            good: [{ field: 'step', is: 'not', value: calls[0]! }],
          },
        },
      },
      {
        key: 'delivered',
        team: 'workshop',
        text: t('Livrer trente commandes en six mois', 'Deliver thirty orders in six months'),
        target: 30,
        unit: t('commandes', 'orders'),
        days: 182,
        count: {
          app: 'making',
          of: { model: ORDERS, of: 'count', where: [is('step', delivered)], good: [] },
        },
        when: { team: ['many'] },
      },
    ],
    sample: [
      {
        key: 'client',
        app: 'sales',
        model: CLIENTS,
        values: {
          title: t('Hôtel des Tilleuls (exemple)', 'Linden Hotel (example)'),
          email: 'bonjour@tilleuls.example',
        },
      },
      {
        key: 'deal',
        app: 'sales',
        model: salesTable('deals'),
        values: {
          title: t('Six tables (exemple)', 'Six tables (example)'),
          client: { sample: 'client' },
          step: s.dealSteps[1],
          who: { me: true },
          need: t('Six tables rondes pour la terrasse.', 'Six round tables for the terrace.'),
        },
      },
      {
        key: 'quote',
        app: 'sales',
        model: QUOTES,
        values: {
          title: t('Six tables (exemple)', 'Six tables (example)'),
          deal: { sample: 'deal' },
          client: { sample: 'client' },
          step: s.quoteSteps[0],
          until: { day: 30 },
          who: { me: true },
          lines: [{ what: t('Table ronde', 'Round table'), quantity: 6, price: 280, rate: 20 }],
        },
      },
      {
        key: 'order',
        app: 'making',
        model: ORDERS,
        values: {
          title: t('Comptoir (exemple)', 'Counter (example)'),
          client: { sample: 'client' },
          step: m.steps[2],
          start: { day: -2 },
          day: { day: 5 },
          who: { me: true },
        },
      },
      {
        key: 'follow',
        app: 'after',
        model: own(1),
        values: {
          title: t('Portes de placard (exemple)', 'Cupboard doors (example)'),
          client: { sample: 'client' },
          step: calls[0],
          day: { day: 30 },
          who: { me: true },
        },
      },
    ],
    first: [
      {
        key: 'client',
        title: t('Écrire un premier client', 'Write down a first client'),
        say: t(
          'Un nom suffit. Une adresse e-mail sert à lui écrire.',
          'A name is enough. An email address is for writing to them.',
        ),
        to: { do: 'record', app: 'sales', model: CLIENTS },
      },
      {
        key: 'catalogue',
        title: t('Écrire vos prix au Catalogue', 'Write your prices in the Catalogue'),
        say: t(
          '{tom} n’en invente aucun : il prend ceux-là.',
          '{tom} invents none: these are the ones used.',
        ),
        to: { do: 'record', app: 'sales', model: salesTable('catalogue') },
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
        to: { do: 'paper', app: 'sales', model: QUOTES },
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
        title: t('Dire à {tom} comment vous faites', 'Tell {tom} how you work'),
        say: t(
          'Sa méthode pour un devis : changez ce qui n’est pas votre façon.',
          'The method for a quote: change what is not your way.',
        ),
        to: { do: 'skill', agent: 'tom', skill: QUOTE },
      },
      {
        key: 'steps',
        title: t('Regarder les suites', 'Look at what follows what'),
        say: t(
          'Du devis à la commande, puis à la facture',
          'From the quote to the order, then to the invoice',
        ),
        to: { do: 'steps', app: 'sales' },
      },
    ],
  };
}
