import { less, ready } from '../../../apps/index.ts';
import type { CompanyModelInput } from '../../shape.ts';
import {
  auto,
  by,
  comes,
  date,
  forPeople,
  guest,
  inWords,
  is,
  light,
  link,
  type Light,
  type Locale,
  long,
  number,
  own,
  PAID,
  paidIn,
  heldBy,
  recast,
  salesTable,
  step,
  tasks,
  text,
  title,
  who,
  withSteps,
} from '../kit.ts';
import { IRIS, SOL, PARTNERS, people as whoIsThere } from './people.ts';

export const [CLIENTS, QUOTES] = [salesTable('clients'), salesTable('quotes')];

/** Its applications, and the words they share with the rest of the model. */
export function parts(locale: Locale) {
  const t = inWords(locale);
  const s = ready.SALES[locale];
  const [, , accepted] = s.quoteSteps;
  const alone = t('Se fait seul', 'Done by itself');

  const people = whoIsThere(locale);

  const quote = (model: string) => link('quote', t('Devis préparé', 'Quote prepared'), model);
  const fromMail = by(IRIS, {
    name: t('Ranger une demande', 'File a request'),
    purpose: t(
      'Lire le message. S’il demande un travail ou un prix : retrouver le client par son adresse, ou créer sa fiche avec ce que le message dit vraiment, puis créer un devis au brouillon avec un objet clair et ce qui est demandé dans les conditions. Ne remplir une ligne que si le Catalogue en donne le prix. Dire ce qui manque pour le finir. Sinon, dire en une phrase de quoi il s’agit, et ne rien créer.',
      'Read the message. If it asks for work or for a price: find the client by their address, or create their record with what the message really says, then create a draft quote with a clear subject and what is asked in its terms. Fill in a line only when the Catalogue gives its price. Say what is missing to finish it. Otherwise, say in one sentence what it is about, and create nothing.',
    ),
    wake: { facts: ['message'] },
    fact: 'request_filed',
    gives: t('Ce qui est demandé, et ce qui manque', 'What is asked, and what is missing'),
    also: [quote(QUOTES)],
    review: true,
  });
  const recommend = by(IRIS, {
    name: t('Demander une recommandation', 'Ask for a recommendation'),
    purpose: t(
      'La facture vient d’être payée. S’il reste d’autres factures à payer pour le même devis, ne rien envoyer et le dire. Sinon, écrire au client un message court : le remercier, et lui demander s’il connaît quelqu’un que ce travail aiderait. Aucune remise ni avantage. Demander l’envoi à son adresse : une personne relit et décide. Sans adresse, ne rien envoyer, et le dire.',
      'The invoice has just been paid. If other invoices of the same quote are still to be paid, send nothing and say so. Otherwise, write the client a short message: thank them, and ask whether they know someone this work would help. No discount and no reward. Ask to send it to their address: a person reads it and decides. Without an address, send nothing, and say so.',
    ),
    wake: comes(salesTable('invoices'), s.invoiceSteps[2]),
    fact: 'recommendation_asked',
    gives: t('Ce qui a été préparé, en une phrase', 'What was prepared, in one sentence'),
  });

  const quotes = ({ paid, come }: { paid: (typeof PAID)[number]; come: string }) => {
    let file = less(recast('sales', locale, IRIS), [salesTable('contacts'), salesTable('deals')]);
    file = {
      ...paidIn(file, paid, locale),
      name: t('Clients et devis', 'Clients and quotes'),
      about: t(
        'Vos clients, vos devis, vos factures et ce qui a été payé.',
        'Your clients, your quotes, your invoices and what was paid.',
      ),
      tasks: tasks([
        [
          t('Remplir ce devis', 'Fill in this quote'),
          t(
            'Lis ce devis et le Catalogue, puis propose ses lignes. N’invente aucun prix : ce qui n’est pas au Catalogue, demande-le-moi.',
            'Read this quote and the Catalogue, then propose its lines. Invent no price: what is not in the Catalogue, ask me for.',
          ),
          4,
        ],
        [
          t('Dire qui doit quoi', 'Say who owes what'),
          t(
            'Quelles factures attendent un paiement, depuis quand, et combien en tout ?',
            'Which invoices wait for a payment, since when, and how much in all?',
          ),
          5,
        ],
      ]),
    };
    if (paid !== 'one') file = heldBy(file, 'reminder_ready', SOL);
    if (come === 'mail') file = withSteps(file, [fromMail]);
    if (come === 'word') file = withSteps(file, [recommend]);
    return forPeople(file, people, {});
  };

  /** What is read of the quotes. */
  const clients = { id: guest(1), name: s.clients, fields: [title(s.name)] };
  const quoted = {
    id: guest(2),
    name: s.quotes,
    fields: [title(s.subject), step(s.step, [...s.quoteSteps]), link('client', s.client, guest(1))],
  };
  const leans = { [guest(1)]: { app: 'quotes', model: CLIENTS } };
  const both = { ...leans, [guest(2)]: { app: 'quotes', model: QUOTES } };
  const small = (a: Omit<Light, 'holder'>) =>
    light({ ...a, holder: IRIS }, people, { [PARTNERS]: 'write' }, locale);

  const hours = small({
    name: t('Temps passé', 'Time spent'),
    about: t('Vos heures, par client.', 'Your hours, by client.'),
    icon: 'clock',
    tables: [
      {
        name: t('Heures', 'Hours'),
        about: t(
          'Ce qui a été fait, pour qui et en combien de temps.',
          'What was done, for whom and in how long.',
        ),
        fields: [
          title(t('Travail', 'Work')),
          link('client', s.client, guest(1)),
          number('hours', t('Heures', 'Hours'), { required: true, min: 0, unit: 'h' }),
          { kind: 'date', key: 'day', label: t('Le', 'On'), required: true, start: { now: true } },
          { kind: 'who', key: 'who', label: t('Fait par', 'Done by'), start: { now: true } },
        ],
      },
    ],
    guests: [clients],
    asks: [
      [
        t('Faire le point du mois', 'Take stock of the month'),
        t(
          'Combien d’heures ce mois-ci, pour quel client, et lesquelles ne sont pas encore sur une facture à ta connaissance ?',
          'How many hours this month, for which client, and which are not yet on an invoice as far as you can tell?',
        ),
        0,
      ],
    ],
    pages: [
      { name: t('Heures', 'Hours'), aim: 'list', table: 0 },
      { name: t('Résultats', 'Results'), aim: 'results', table: 0 },
    ],
  });
  const steps = t(
    ['À commencer', 'En cours', 'À relire', 'Livré'],
    ['To begin', 'Under way', 'To proofread', 'Delivered'],
  );
  const projects = small({
    name: t('Projets', 'Projects'),
    about: t('Où en est chaque projet, et pour quand.', 'Where each project stands, and for when.'),
    icon: 'flag',
    tables: [
      {
        name: t('Mes projets', 'My projects'),
        about: t(
          'Ce qui est promis, de la commande à la livraison.',
          'What is promised, from the order to the delivery.',
        ),
        fields: [
          title(t('Projet', 'Project')),
          link('client', s.client, guest(1)),
          link('quote', s.quote, guest(2)),
          step(s.step, steps),
          date('day', t('Pour le', 'Due')),
          who(t('Suivi par', 'Followed by')),
          long('notes', t('Notes', 'Notes')),
        ],
      },
    ],
    guests: [clients, quoted],
    steps: [
      auto(t('Ouvrir le projet', 'Open the project'), 'project_open', comes(guest(2), accepted), {
        kind: 'make',
        model: own(1),
        values: { title: { read: 'title' }, client: { read: 'client' }, quote: { self: true } },
      }),
    ],
    asks: [
      [
        t('Dire ce qui risque de déborder', 'Say what may overrun'),
        t(
          'Quels projets risquent de ne pas être livrés à temps, et pourquoi ?',
          'Which projects may not be delivered on time, and why?',
        ),
        0,
      ],
    ],
    pages: [
      { name: t('Projets', 'Projects'), aim: 'steps', table: 0 },
      { name: t('Dates', 'Dates'), aim: 'calendar', table: 0 },
    ],
  });
  const ways = t(['Entrée', 'Sortie'], ['In', 'Out']);
  const moved = (way: string) => ({
    model: own(2),
    by: 'product',
    of: 'quantity',
    where: [is('way', way)],
  });
  const goods = small({
    name: t('Produits', 'Products'),
    about: t('Ce que vous vendez, et ce qu’il reste.', 'What you sell, and what is left.'),
    icon: 'box',
    tables: [
      {
        name: t('Mes produits', 'My products'),
        about: t(
          'Ce qu’il reste se compte avec les entrées et les sorties.',
          'What is left is counted from what came in and went out.',
        ),
        fields: [
          title(t('Produit', 'Product')),
          number('left', t('Il en reste', 'Left'), {
            calc: { gather: [moved(ways[0]!), { ...moved(ways[1]!), way: 'less' }] },
          }),
          number('min', t('À garder', 'To keep'), { min: 0 }),
          number('missing', t('À refaire', 'To make again'), {
            min: 0,
            calc: { do: 'subtract', of: ['min', 'left'] },
          }),
          { kind: 'money', key: 'price', label: s.price },
        ],
      },
      {
        name: t('Entrées et sorties', 'In and out'),
        about: t('Ce qui est fait, vendu, donné ou perdu.', 'What is made, sold, given or lost.'),
        fields: [
          title(t('Raison', 'Reason')),
          link('product', t('Produit', 'Product'), own(1), { required: true }),
          { kind: 'choice', key: 'way', label: t('Sens', 'Way'), options: ways, required: true },
          number('quantity', s.quantity, { required: true, min: 0 }),
          { kind: 'date', key: 'day', label: t('Le', 'On'), start: { now: true } },
        ],
      },
    ],
    asks: [
      [
        t('Dire ce qui va manquer', 'Say what will run out'),
        t(
          'Quels produits sont sous ce que je veux garder, et de combien ?',
          'Which products are below what I want to keep, and by how much?',
        ),
        0,
      ],
    ],
    pages: [
      { name: t('Produits', 'Products'), aim: 'list', table: 0 },
      { name: t('Entrées et sorties', 'In and out'), aim: 'list', table: 1 },
    ],
  });
  const asked = t(
    ['Reçue', 'Devis au brouillon', 'Répondue', 'Écartée'],
    ['Received', 'Draft quote', 'Answered', 'Set aside'],
  );
  const requests = light(
    {
      name: t('Demandes', 'Requests'),
      about: t(
        'Le formulaire que vous envoyez, et ce qui en arrive.',
        'The form you send, and what comes from it.',
      ),
      icon: 'mail',
      holder: IRIS,
      tables: [
        {
          name: t('Demandes reçues', 'Requests received'),
          about: t(
            'Ce que l’on vous demande, par le formulaire ou autrement.',
            'What people ask you, through the form or otherwise.',
          ),
          fields: [
            title(t('Votre demande, en une ligne', 'Your request, in one line')),
            text('name', t('Votre nom', 'Your name'), { required: true }),
            text('email', t('Votre e-mail', 'Your email'), { format: 'email', required: true }),
            long('need', t('Dites-en plus', 'Tell us more')),
            step(s.step, asked),
          ],
        },
      ],
      guests: [clients, quoted],
      steps: [
        by(IRIS, {
          name: t('Préparer un devis', 'Prepare a quote'),
          purpose: t(
            'Lire la demande. Retrouver le client par son adresse, ou créer sa fiche avec ce que la demande dit vraiment. Créer un devis au brouillon à son nom, avec un objet clair et ce qui est demandé dans les conditions. Ne remplir une ligne que si le Catalogue en donne le prix. Si ce n’est pas une demande, ne rien créer. Dire ce qui manque pour finir.',
            'Read the request. Find the client by their address, or create their record with what the request really says. Create a draft quote in their name, with a clear subject and what is asked in its terms. Fill in a line only when the Catalogue gives its price. If it is not a request, create nothing. Say what is missing to finish.',
          ),
          wake: comes(own(1), asked[0]!),
          fact: 'request_filed',
          gives: t('Ce qui est demandé, et ce qui manque', 'What is asked, and what is missing'),
          also: [quote(guest(2))],
          review: true,
        }),
        auto(
          t('Noter que le devis est au brouillon', 'Note that the quote is drafted'),
          'request_noted',
          {
            facts: ['request_filed'],
            when: [{ fact: 'request_filed', field: 'quote', is: 'filled' }],
          },
          { kind: 'change', values: { step: { value: asked[1]! } } },
        ),
      ],
      asks: [
        [
          t('Dire à qui répondre', 'Say whom to answer'),
          t(
            'Quelles demandes attendent une réponse, depuis quand, et que manque-t-il pour chacune ?',
            'Which requests wait for an answer, since when, and what is missing for each?',
          ),
          0,
        ],
      ],
      pages: [
        { name: t('Demandes', 'Requests'), aim: 'steps', table: 0 },
        { name: t('Formulaire', 'Form'), aim: 'form', table: 0 },
      ],
    },
    people,
    {},
    locale,
  );

  const apps: CompanyModelInput['apps'] = [
    ...PAID.flatMap((paid) =>
      (['mail', 'word', 'form'] as const).map((come) => ({
        key: 'quotes',
        file: quotes({ paid, come }),
        when: { pay: [paid], come: [come] },
      })),
    ),
    { key: 'hours', file: hours, guests: leans, when: { sell: ['time'] } },
    { key: 'projects', file: projects, guests: both, when: { sell: ['work'] } },
    { key: 'goods', file: goods, when: { sell: ['goods'] } },
    { key: 'requests', file: requests, guests: both, when: { come: ['form'] } },
  ];
  return { apps, accepted, alone, steps, ways, people };
}
