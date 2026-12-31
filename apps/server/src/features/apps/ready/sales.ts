import type { Condition } from '@kete/base';
import { build } from '../build.ts';
import { part } from '../part.ts';
import { type AppFileInput, INSTALLER } from '../shape.ts';
import type { Locale } from '../words.ts';
import { at, id, is, salesFields, type Table, TABLES } from './sales-tables.ts';
import { SALES } from './sales-words.ts';

export { id as salesTable };
const AGENT = part(90);

type Attributions = NonNullable<AppFileInput['attributions']>;
type Definition = Attributions[number]['definition'];

export function sales(locale: Locale): AppFileInput {
  const t = SALES[locale];
  const s = t.steps;
  const [, proposal, won, lost] = t.dealSteps;
  const [, sent, accepted, refused] = t.quoteSteps;
  const [toSend, gone, paid, cancelled] = t.invoiceSteps;
  const [, credited] = t.creditSteps;
  const fields = salesFields(locale);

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
        ...(key === 'credits' && { freeze: { field: 'step', at: [credited] } }),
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
        // One that never left needs none: it has no number.
        auto(
          s.credit,
          'credit_ready',
          comes('invoices', cancelled, { field: 'number', is: 'filled' }),
          {
            kind: 'make',
            model: id('credits'),
            values: {
              title: { read: 'title' },
              invoice: { self: true },
              client: { read: 'client' },
              lines: { read: 'lines' },
              part: { read: 'part' },
              own_net: { read: 'own_net' },
              own_tax: { read: 'own_tax' },
            },
          },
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
            fields: [
              'sent_on',
              'until',
              'lines',
              'by_rate',
              'net',
              'tax',
              'total',
              'parts',
              'terms',
            ],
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
              'delivered',
              'due',
              'part',
              'lines',
              'by_rate',
              'net',
              'tax',
              'total',
              'credited',
              'paid',
              'left',
              'terms',
            ],
            earlier: {
              label: t.already,
              by: 'quote',
              fields: ['number', 'part', 'sent_on', 'total'],
            },
          },
        },
        {
          model: id('credits'),
          paper: {
            title: t.paperCredit,
            to: 'client',
            fields: [
              'invoice',
              'sent_on',
              'part',
              'why',
              'lines',
              'by_rate',
              'net',
              'tax',
              'total',
            ],
          },
        },
      ],
      pages: [
        { name: t.home, aim: 'home', table: at('deals') },
        { name: t.deals, aim: 'steps', table: at('deals') },
        { name: t.quotes, aim: 'list', table: at('quotes') },
        { name: t.invoices, aim: 'list', table: at('invoices') },
        { name: t.credits, aim: 'list', table: at('credits') },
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
  // What was invoiced: neither what has not left yet, nor what was cancelled.
  const issued: Condition[] = [{ field: 'step', is: 'any', value: [gone!, paid!] }];
  const billed = { of: 'sum' as const, field: 'net' };
  const views = file.views!.map((v): typeof v => {
    const { model, shape, measure, parts } = v.view;
    if (model !== id('invoices') || (shape !== 'number' && shape !== 'chart')) return v;
    if (parts?.[0]?.by === 'step') return v;
    const what =
      shape === 'chart'
        ? { name: t.billedMonths, measure: billed }
        : measure?.of === 'sum'
          ? { name: t.billed, measure: billed }
          : { name: t.gone };
    return { ...v, view: { ...v.view, ...what, where: issued } };
  });
  const [first, ...boards] = file.boards!;
  return {
    ...file,
    views: [...waits, ...views] as AppFileInput['views'],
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
