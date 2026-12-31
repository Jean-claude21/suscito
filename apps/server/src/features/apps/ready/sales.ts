import type { Condition, FieldInput } from '@kete/base';
import { build } from '../build.ts';
import { part } from '../part.ts';
import { type AppFileInput, INSTALLER } from '../shape.ts';
import type { Locale } from '../words.ts';
import { date, long, step, title, who } from './plain.ts';
import { SALES } from './sales-words.ts';

const TABLES = [
  'clients',
  'contacts',
  'deals',
  'catalogue',
  'quotes',
  'invoices',
  'payments',
] as const;
type Table = (typeof TABLES)[number];
const at = (t: Table) => TABLES.indexOf(t);
const id = (t: Table) => part(at(t) + 1);
export { id as salesTable };
const AGENT = part(90);

const link = (key: string, label: string, to: Table, more: object = {}): FieldInput => ({
  kind: 'link',
  key,
  label,
  model: id(to),
  ...more,
});
const money = (key: string, label: string, more: object = {}): FieldInput => ({
  kind: 'money',
  key,
  label,
  ...more,
});
/** What a link of the same record leads to is read there. */
const pulled = (read: string, by: string) => ({ start: { by, read } });
const is = (field: string, value: string) => ({ field, is: 'equal' as const, value });

type Attributions = NonNullable<AppFileInput['attributions']>;
type Definition = Attributions[number]['definition'];

export function sales(locale: Locale): AppFileInput {
  const t = SALES[locale];
  const s = t.steps;
  const [, proposal, won, lost] = t.dealSteps;
  const [, sent, accepted, refused] = t.quoteSteps;
  const [toSend, gone, paid, cancelled] = t.invoiceSteps;

  /** The day it leaves: given by itself then, and written on the document. */
  const sentOn = (at: string[]) =>
    ({
      ...date('sent_on', t.dated),
      show: [{ field: 'step', is: 'any', value: at }],
      start: { now: true },
    }) as FieldInput;
  const lines: FieldInput = {
    kind: 'lines',
    key: 'lines',
    label: t.lines,
    columns: [
      { kind: 'link', key: 'article', label: t.article, model: id('catalogue') },
      { kind: 'text', key: 'what', label: t.what, required: true, ...pulled('title', 'article') },
      { kind: 'number', key: 'quantity', label: t.quantity, required: true },
      {
        kind: 'money',
        key: 'price',
        label: t.price,
        required: true,
        ...pulled('price', 'article'),
      },
      { kind: 'number', key: 'rate', label: t.rate, unit: '%', ...pulled('rate', 'article') },
      {
        kind: 'money',
        key: 'amount',
        label: t.amount,
        total: true,
        calc: { do: 'multiply', of: ['quantity', 'price'] },
      },
      {
        kind: 'money',
        key: 'taxes',
        label: t.taxes,
        calc: { do: 'multiply', of: ['quantity', 'price', 'rate', 0.01] },
      },
    ],
  };
  const whenParts = { show: [{ field: 'parts', is: 'filled' as const }] };
  const fields: Record<Table, FieldInput[]> = {
    clients: [
      title(t.name),
      { kind: 'text', key: 'email', label: t.email, format: 'email' },
      { kind: 'text', key: 'phone', label: t.phone, format: 'phone' },
      long('address', t.address),
      { kind: 'text', key: 'tax_id', label: t.taxId },
      who(t.who),
      money('owes', t.owes, {
        calc: {
          gather: [{ model: id('invoices'), by: 'client', of: 'left', where: [is('step', gone)] }],
        },
      }),
    ],
    contacts: [
      title(t.name),
      link('client', t.client, 'clients'),
      { kind: 'text', key: 'job', label: t.job },
      { kind: 'text', key: 'email', label: t.email, format: 'email' },
      { kind: 'text', key: 'phone', label: t.phone, format: 'phone' },
    ],
    deals: [
      title(t.subject),
      link('client', t.client, 'clients'),
      link('contact', t.contact, 'contacts'),
      step(t.step, [...t.dealSteps]),
      money('worth', t.worth),
      date('closing', t.closing),
      who(t.who),
      long('need', t.need),
      { ...long('reason', t.reason), show: [is('step', lost)] },
    ],
    catalogue: [
      title(t.article),
      money('price', t.price),
      { kind: 'number', key: 'rate', label: t.rate, unit: '%', min: 0, max: 100 },
      { kind: 'text', key: 'unit', label: t.unit },
      long('more', t.more),
    ],
    quotes: [
      title(t.subject),
      { kind: 'serial', key: 'number', label: t.number, prefix: 'DEV', yearly: true },
      link('deal', t.deal, 'deals'),
      link('client', t.client, 'clients', { required: true, ...pulled('client', 'deal') }),
      step(t.step, [...t.quoteSteps]),
      sentOn([sent, accepted, refused]),
      date('until', t.until),
      who(t.who),
      lines,
      money('net', t.net, { calc: { sum: 'lines', of: 'amount' } }),
      money('tax', t.tax, { calc: { sum: 'lines', of: 'taxes' } }),
      money('total', t.total, { calc: { do: 'add', of: ['net', 'tax'] } }),
      {
        kind: 'lines',
        key: 'parts',
        label: t.parts,
        help: t.partsHelp,
        columns: [
          { kind: 'text', key: 'label', label: t.part, required: true },
          { kind: 'number', key: 'percent', label: t.percent, required: true, min: 0, max: 100 },
          { kind: 'money', key: 'net', label: t.partNet, calc: { share: 'net', by: 'percent' } },
          { kind: 'money', key: 'tax', label: t.partTax, calc: { share: 'tax', by: 'percent' } },
          {
            kind: 'money',
            key: 'gross',
            label: t.partGross,
            total: true,
            calc: { do: 'add', of: ['net', 'tax'] },
          },
        ],
      },
      {
        kind: 'number',
        key: 'percent',
        label: t.partsTotal,
        unit: '%',
        calc: { sum: 'parts', of: 'percent' },
        ...whenParts,
      },
      long('terms', t.terms),
    ],
    invoices: [
      title(t.subject),
      {
        kind: 'serial',
        key: 'number',
        label: t.number,
        prefix: 'FAC',
        yearly: true,
        show: [{ field: 'step', is: 'any', value: [gone, paid] }],
      },
      link('client', t.client, 'clients', { required: true, ...pulled('client', 'quote') }),
      link('quote', t.quote, 'quotes'),
      step(t.step, [...t.invoiceSteps]),
      sentOn([gone, paid]),
      date('due', t.due),
      { kind: 'text', key: 'part', label: t.partOf },
      lines,
      money('own_net', t.ownNet, { show: [{ field: 'part', is: 'filled' }] }),
      money('own_tax', t.ownTax, { show: [{ field: 'part', is: 'filled' }] }),
      money('net', t.net, { calc: { sum: 'lines', of: 'amount' }, instead: 'own_net' }),
      money('tax', t.tax, { calc: { sum: 'lines', of: 'taxes' }, instead: 'own_tax' }),
      money('total', t.total, { calc: { do: 'add', of: ['net', 'tax'] } }),
      money('paid', t.paid, {
        calc: { gather: [{ model: id('payments'), by: 'invoice', of: 'amount' }] },
      }),
      money('left', t.left, { calc: { do: 'subtract', of: ['total', 'paid'] } }),
      long('terms', t.terms),
      long('reminder', t.reminder),
      date('reminded', t.reminded),
    ],
    payments: [
      title(t.reference),
      link('invoice', t.invoice, 'invoices', { required: true }),
      money('amount', t.amount, { required: true }),
      { ...date('received', t.received), required: true, start: { now: true } } as FieldInput,
      { kind: 'choice', key: 'way', label: t.way, options: [...t.ways] },
    ],
  };

  const auto = (
    name: string,
    fact: string,
    wake: Definition['wake'],
    does: object,
  ): Attributions[number] => ({
    definition: {
      name,
      holder: { kind: 'auto' },
      wake,
      does: { ...does, who: INSTALLER } as Definition['does'],
      result: { fact, title: name },
    },
  });
  const comes = (model: Table, value: string, ...where: Condition[]) => ({
    start: {
      on: 'record' as const,
      model: id(model),
      field: 'step',
      where: [is('step', value), ...where],
    },
  });
  const invoice = {
    title: { read: 'title' },
    client: { read: 'client' },
    quote: { self: true },
    due: { day: 30 },
    lines: { read: 'lines' },
    terms: { read: 'terms' },
  };

  const file = build(
    {
      name: t.app,
      about: t.about,
      icon: 'chart',
      holder: AGENT,
      models: TABLES.map((key) => ({
        id: id(key),
        name: t[key],
        description: t[`${key}About`],
        fields: fields[key],
        ...(key === 'quotes' && {
          freeze: { field: 'step', at: [sent, accepted, refused] },
          rules: [
            {
              key: 'parts',
              name: t.partsRule,
              when: [{ field: 'step', is: 'any' as const, value: [sent, accepted] }],
              hold: [{ field: 'percent', is: 'equal' as const, value: 100 }],
            },
          ],
        }),
        ...(key === 'invoices' && {
          freeze: { field: 'step', at: [gone, paid, cancelled], open: ['reminder', 'reminded'] },
        }),
      })),
      agents: [{ id: AGENT, definition: t.agent }],
      attributions: [
        auto(s.quote, 'quote_ready', comes('deals', proposal), {
          kind: 'make',
          model: id('quotes'),
          values: {
            title: { read: 'title' },
            deal: { self: true },
            client: { read: 'client' },
            until: { day: 30 },
            who: { read: 'who' },
          },
        }),
        auto(s.won, 'deal_won', comes('quotes', accepted), {
          kind: 'change',
          by: 'deal',
          values: { step: { value: won }, worth: { read: 'net' } },
        }),
        auto(s.whole, 'invoice_ready', comes('quotes', accepted, { field: 'parts', is: 'empty' }), {
          kind: 'make',
          model: id('invoices'),
          values: invoice,
        }),
        auto(
          s.byPart,
          'invoices_ready',
          comes('quotes', accepted, { field: 'parts', is: 'filled' }),
          {
            kind: 'make',
            model: id('invoices'),
            each: { lines: 'parts' },
            values: {
              ...invoice,
              part: { column: 'label' },
              own_net: { column: 'net' },
              own_tax: { column: 'tax' },
            },
          },
        ),
        {
          definition: {
            name: s.why.name,
            purpose: s.why.purpose,
            holder: { kind: 'person', id: INSTALLER },
            wake: comes('quotes', refused),
            result: {
              fact: 'refusal_explained',
              title: s.why.result,
              fields: [
                { kind: 'text', key: 'reason', label: s.why.reason, long: true, required: true },
              ],
            },
          },
        },
        auto(
          s.lost,
          'deal_lost',
          { facts: ['refusal_explained'] },
          {
            kind: 'change',
            by: 'deal',
            values: {
              step: { value: lost },
              reason: { said: 'reason', fact: 'refusal_explained' },
            },
          },
        ),
        auto(
          s.paid,
          'invoice_paid',
          {
            start: {
              on: 'record',
              model: id('invoices'),
              where: [is('step', gone), { field: 'left', is: 'until', value: 0 }],
            },
          },
          { kind: 'change', values: { step: { value: paid } } },
        ),
        // A payment taken back, or that was a mistake.
        auto(
          s.again,
          'invoice_open_again',
          {
            start: {
              on: 'record',
              model: id('invoices'),
              where: [is('step', paid), { field: 'left', is: 'over', value: 0 }],
            },
          },
          { kind: 'change', values: { step: { value: gone } } },
        ),
        {
          definition: {
            name: s.remind.name,
            purpose: s.remind.purpose,
            holder: { kind: 'agent', id: AGENT },
            wake: {
              ...comes('invoices', gone, { field: 'left', is: 'over', value: 0 }),
              after: { n: 3, unit: 'day', from: 'due' },
            },
            result: {
              fact: 'reminder_ready',
              title: s.remind.result,
              fields: [
                { kind: 'text', key: 'text', label: s.remind.text, long: true, required: true },
              ],
            },
          },
        },
        // Noted once it left, and never before.
        auto(
          s.keep,
          'reminder_kept',
          { facts: ['reminder_ready', 'send_message_done'], mode: 'all' },
          {
            kind: 'change',
            values: {
              reminder: { said: 'text', fact: 'send_message_done' },
              reminded: { day: 0 },
            },
          },
        ),
      ],
      tasks: t.asks.map(([name, say, on], i) => ({
        id: part(200 + i),
        model: id(on),
        name,
        say,
      })),
      papers: [
        {
          model: id('quotes'),
          paper: {
            title: t.paperQuote,
            to: 'client',
            fields: ['sent_on', 'until', 'lines', 'net', 'tax', 'total', 'parts', 'terms'],
            sign: t.sign,
          },
        },
        {
          model: id('invoices'),
          paper: {
            title: t.paperInvoice,
            to: 'client',
            fields: [
              'sent_on',
              'due',
              'part',
              'lines',
              'net',
              'tax',
              'total',
              'paid',
              'left',
              'terms',
            ],
          },
        },
      ],
      pages: [
        { name: t.home, aim: 'home', table: at('deals') },
        { name: t.deals, aim: 'steps', table: at('deals') },
        { name: t.quotes, aim: 'list', table: at('quotes') },
        { name: t.invoices, aim: 'list', table: at('invoices') },
        { name: t.payments, aim: 'list', table: at('payments') },
        { name: t.clients, aim: 'list', table: at('clients') },
        { name: t.contacts, aim: 'list', table: at('contacts') },
        { name: t.catalogue, aim: 'list', table: at('catalogue') },
        { name: t.results, aim: 'results', table: at('invoices') },
      ],
    },
    locale,
  );

  // Where one arrives: what waits, before how much there is.
  const waits = [
    {
      name: t.toCollect,
      model: id('invoices'),
      where: [is('step', gone)],
      measure: { of: 'sum', field: 'left' },
    },
    {
      name: t.late,
      model: id('invoices'),
      where: [is('step', gone), { field: 'due', is: 'until', value: 'today-1' }],
    },
    { name: t.waiting, model: id('quotes'), where: [is('step', sent)] },
    { name: t.toSend, model: id('invoices'), where: [is('step', toSend)] },
  ].map((view, i) => ({ id: part(300 + i), view: { ...view, shape: 'number' as const } }));
  const [first, ...boards] = file.boards!;
  return {
    ...file,
    views: [...waits, ...file.views!] as AppFileInput['views'],
    boards: [
      {
        ...first!,
        tiles: [
          ...waits.map((w) => ({ view: w.id, width: 1 })),
          // The deals by step, as `build` made them.
          first!.tiles.at(-1)!,
        ],
      },
      ...boards,
    ],
  };
}
