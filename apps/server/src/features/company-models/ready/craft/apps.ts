import { type AppFile, less, ready } from '../../../apps/index.ts';
import type { CompanyModelInput } from '../../shape.ts';
import {
  auto,
  by,
  comes,
  date,
  forPeople,
  guest,
  inWords,
  light,
  link,
  type Light,
  type Locale,
  long,
  makingTable,
  number,
  type Opened,
  own,
  PAID,
  type Paid,
  paidIn,
  recast,
  salesTable,
  step,
  text,
  title,
  who,
  withField,
  withSteps,
} from '../kit.ts';
import { MILA, TOM, SALES, WORKSHOP, AFTER, people as whoIsThere } from './people.ts';

export const [CLIENTS, QUOTES, ORDERS] = [
  salesTable('clients'),
  salesTable('quotes'),
  makingTable('orders'),
];

/** Its applications, and the words they share with the rest of the model. */
export function parts(locale: Locale) {
  const t = inWords(locale);
  const s = ready.SALES[locale];
  const m = ready.MAKING[locale];
  const [, planned, , delivered] = m.steps;
  const alone = t('Se fait seul', 'Done by itself');

  const people = whoIsThere(locale);
  const all = { [SALES]: 'write', [WORKSHOP]: 'write', [AFTER]: 'read' } as const;
  const app = (a: Light, opened: Opened) => light(a, people, opened, locale);

  const selling = (paid: Paid) =>
    forPeople(
      withSteps(paidIn(recast('sales', locale, TOM), paid, locale), [
        by(MILA, {
          name: t('Ranger une demande', 'File a request'),
          purpose: t(
            'Lire le message. S’il demande un travail ou un prix : retrouver le client par son adresse, ou créer sa fiche avec ce que le message dit vraiment, puis créer une affaire avec le besoin dans ses mots. Dire ce qui manque pour faire un devis : mesures, photo, lieu, délai. Si le message parle d’un travail déjà livré, le dire et ne pas créer d’affaire. Ne promettre ni prix ni date.',
            'Read the message. If it asks for work or for a price: find the client by their address, or create their record with what the message really says, then create a deal with the need in their words. Say what is missing for a quote: measures, a picture, the place, the time. If the message is about work already delivered, say so and create no deal. Promise no price and no date.',
          ),
          wake: { facts: ['message'] },
          fact: 'request_filed',
          gives: t('Ce qui est demandé, et ce qui manque', 'What is asked, and what is missing'),
          also: [link('deal', s.deal, salesTable('deals'))],
          team: SALES,
        }),
        by(TOM, {
          name: t('Remplir le devis', 'Fill in the quote'),
          purpose: t(
            'Le devis vient d’être créé, vide. Lire le besoin de l’affaire et le Catalogue. Écrire les lignes dont le Catalogue donne le prix. Pour le reste, ne rien inventer : dire ce qu’il faut chiffrer. Laisser le devis au brouillon : une personne le relit et l’envoie.',
            'The quote has just been created, empty. Read the need of the deal and the Catalogue. Write the lines whose price the Catalogue gives. For the rest, invent nothing: say what has to be priced. Leave the quote as a draft: a person reads it and sends it.',
          ),
          wake: { facts: ['quote_ready'] },
          fact: 'quote_filled',
          gives: t(
            'Ce qui est chiffré, et ce qui reste à chiffrer',
            'What is priced, and what is left to price',
          ),
          review: true,
          team: SALES,
        }),
      ]),
      people,
      { [SALES]: 'write', [AFTER]: { [CLIENTS]: 'read' } },
    );

  const making = (stock: boolean, fix: boolean) => {
    let file: AppFile = less(
      recast('making', locale, TOM),
      stock
        ? [makingTable('contents')]
        : (['contents', 'articles', 'buys', 'moves'] as const).map(makingTable),
    );
    file = { ...file, name: t('Atelier', 'Workshop') };
    if (!stock) {
      file = {
        ...file,
        about: t(
          'Ce qu’il faut faire, pour qui et pour quand.',
          'What there is to do, for whom and for when.',
        ),
      };
      file = withField(file, ORDERS, 'supplies', (f) => ({
        kind: 'lines',
        key: 'supplies',
        label: f.label,
        columns: [
          { kind: 'text', key: 'what', label: t('Fourniture', 'Supply'), required: true },
          { kind: 'number', key: 'quantity', label: s.quantity, min: 0 },
          { kind: 'text', key: 'note', label: m.note },
        ],
      }));
    }
    if (fix)
      file = withField(file, ORDERS, 'what', () =>
        long('what', t('Ce qui ne va pas', 'What is wrong')),
      );
    return forPeople(file, people, all);
  };

  const clients = {
    id: guest(1),
    name: s.clients,
    fields: [title(s.name), text('email', s.email)],
  };
  const orders = {
    id: guest(2),
    name: m.orders,
    fields: [
      title(m.title),
      link('client', s.client, guest(1)),
      step(m.step, [...m.steps]),
      who(m.who),
      date('day', m.day),
      {
        kind: 'lines' as const,
        key: 'supplies',
        label: m.supplies,
        columns: [
          { kind: 'text' as const, key: 'what', label: t('Fourniture', 'Supply') },
          { kind: 'number' as const, key: 'quantity', label: s.quantity },
        ],
      },
    ],
  };
  const { fields: ordered } = orders;
  /** Without what only a workshop with no stock has. */
  const plainOrders = { ...orders, fields: ordered.slice(0, -1) };
  const leans = {
    [guest(1)]: { app: 'sales', model: CLIENTS },
    [guest(2)]: { app: 'making', model: ORDERS },
  };

  const places = t(['À préparer', 'Sur place', 'Terminé'], ['To prepare', 'On site', 'Finished']);
  const sites = app(
    {
      name: t('Chantiers', 'Sites'),
      about: t(
        'Chaque pose chez un client, avec son jour et qui y va.',
        'Each fitting at a client’s, with its day and who goes.',
      ),
      icon: 'map',
      holder: TOM,
      tables: [
        {
          name: t('Les chantiers', 'The sites'),
          about: t('Une commande prévue ouvre son chantier.', 'A planned order opens its site.'),
          fields: [
            title(t('Chantier', 'Site')),
            link('order', m.title, guest(2)),
            link('client', s.client, guest(1)),
            step(s.step, places),
            date('day', t('Le', 'On')),
            who(t('Y va', 'Goes there')),
            long('place', t('Lieu et accès', 'Place and access')),
          ],
        },
      ],
      guests: [clients, plainOrders],
      steps: [
        auto(t('Ouvrir le chantier', 'Open the site'), 'site_open', comes(guest(2), planned), {
          kind: 'make',
          model: own(1),
          values: {
            title: { read: 'title' },
            order: { self: true },
            client: { read: 'client' },
            day: { read: 'day' },
            who: { read: 'who' },
          },
        }),
        auto(
          t('Marquer la commande livrée', 'Mark the order delivered'),
          'order_delivered',
          comes(own(1), places[2]!, { field: 'order', is: 'filled' }),
          { kind: 'change', by: 'order', values: { step: { value: delivered } } },
        ),
      ],
      asks: [
        [
          t('Préparer la semaine', 'Prepare the week'),
          t(
            'Quels chantiers cette semaine, où, avec qui, et que manque-t-il pour y aller ?',
            'Which sites this week, where, with whom, and what is missing to go?',
          ),
          0,
        ],
      ],
      pages: [
        { name: t('Chantiers', 'Sites'), aim: 'steps', table: 0 },
        { name: t('Calendrier', 'Calendar'), aim: 'calendar', table: 0 },
      ],
    },
    all,
  );

  const purchases = app(
    {
      name: t('Achats à la demande', 'Purchases on demand'),
      about: t('Ce qu’il faut acheter pour chaque commande.', 'What to buy for each order.'),
      icon: 'box',
      holder: TOM,
      tables: [
        {
          name: t('Achats à faire', 'Things to buy'),
          about: t(
            'Une commande prévue donne une ligne par fourniture.',
            'A planned order gives one line for each supply.',
          ),
          fields: [
            title(t('Fourniture', 'Supply')),
            link('order', t('Pour', 'For'), guest(2)),
            step(s.step, [...m.buySteps]),
            number('quantity', s.quantity, { min: 0 }),
            text('supplier', m.supplier),
            { kind: 'money', key: 'price', label: m.price },
            date('day', t('Pour le', 'Due')),
            who(m.who),
          ],
        },
      ],
      guests: [clients, orders],
      steps: [
        auto(
          t('Lister les achats', 'List what to buy'),
          'purchases_listed',
          comes(guest(2), planned),
          {
            kind: 'make',
            model: own(1),
            each: { lines: 'supplies' },
            values: {
              title: { column: 'what' },
              quantity: { column: 'quantity' },
              order: { self: true },
              day: { read: 'day' },
            },
          },
        ),
      ],
      asks: [
        [
          t('Regrouper par fournisseur', 'Group by supplier'),
          t(
            'Regroupe ce qui reste à acheter, par fournisseur, avec les quantités.',
            'Group what is left to buy, by supplier, with quantities.',
          ),
          0,
        ],
      ],
      pages: [{ name: t('Achats', 'Purchases'), aim: 'steps', table: 0 }],
    },
    all,
  );

  const calls = t(
    ['À rappeler', 'À reprendre', 'Réglé'],
    ['To call back', 'To put right', 'Settled'],
  );
  const after = app(
    {
      name: t('Après la livraison', 'After delivery'),
      about: t(
        'Un mois après, on demande si tout va bien. Ce qui ne va pas est repris.',
        'A month later, we ask whether all is well. What is not is put right.',
      ),
      icon: 'flag',
      holder: MILA,
      tables: [
        {
          name: t('Suivis après livraison', 'Follow-ups'),
          about: t('Un par commande livrée.', 'One for each order delivered.'),
          fields: [
            title(t('Suivi', 'Follow-up')),
            link('client', s.client, guest(1)),
            link('order', m.title, guest(2)),
            step(s.step, calls),
            date('day', t('Rappeler le', 'Call back on')),
            who(t('Suivi par', 'Followed by')),
            long('said', t('Ce que le client en dit', 'What the client says')),
          ],
        },
      ],
      guests: [clients, plainOrders],
      steps: [
        auto(
          t('Prévoir le rappel', 'Plan the call back'),
          'call_planned',
          comes(guest(2), delivered),
          {
            kind: 'make',
            model: own(1),
            values: {
              title: { read: 'title' },
              client: { read: 'client' },
              order: { self: true },
              who: { read: 'who' },
              day: { day: 30 },
            },
          },
        ),
        by(MILA, {
          name: t('Prendre des nouvelles', 'Ask how it goes'),
          purpose: t(
            'Le jour du rappel est venu. Écrire au client un message court : rappeler ce qui a été livré, demander si tout va bien. Ne rien vendre, ne promettre ni réparation ni date. Demander l’envoi à son adresse : une personne relit et décide. Sans adresse, ne rien envoyer, et dire qui appeler.',
            'The day to call back has come. Write the client a short message: recall what was delivered, ask whether all is well. Sell nothing, promise no repair and no date. Ask to send it to their address: a person reads it and decides. Without an address, send nothing, and say whom to call.',
          ),
          wake: {
            ...comes(own(1), calls[0]!, { field: 'day', is: 'filled' }),
            after: { n: 0, unit: 'day', from: 'day' },
          },
          fact: 'news_asked',
          gives: t('Ce qui a été préparé, en une phrase', 'What was prepared, in one sentence'),
          team: AFTER,
        }),
      ],
      asks: [
        [
          t('Dire ce qui revient souvent', 'Say what comes back often'),
          t(
            'Dans ce que les clients ont dit, qu’est-ce qui revient, et sur quels travaux ?',
            'In what clients said, what comes back, and on which work?',
          ),
          0,
        ],
      ],
      pages: [
        { name: t('Suivis', 'Follow-ups'), aim: 'steps', table: 0 },
        { name: t('Rappels', 'Call backs'), aim: 'calendar', table: 0 },
      ],
    },
    { [SALES]: 'read', [AFTER]: 'write' },
  );

  const apps: CompanyModelInput['apps'] = [
    ...PAID.map((paid) => ({ key: 'sales', file: selling(paid), when: { pay: [paid] } })),
    ...[true, false].flatMap((stock) =>
      [true, false].map((fix) => ({
        key: 'making',
        file: making(stock, fix),
        guests: {
          [makingTable('clients')]: { app: 'sales', model: CLIENTS },
          [makingTable('quotes')]: { app: 'sales', model: QUOTES },
        },
        when: { stock: [stock ? 'yes' : 'no'], do: fix ? ['fix'] : ['make', 'set'] },
      })),
    ),
    { key: 'sites', file: sites, guests: leans, when: { do: ['set'] } },
    { key: 'purchases', file: purchases, guests: leans, when: { stock: ['no'] } },
    { key: 'after', file: after, guests: leans },
  ];
  return { apps, alone, delivered, calls, people };
}
