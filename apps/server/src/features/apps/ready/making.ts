import type { Condition, FieldInput } from '@kete/base';
import { build } from '../build.ts';
import { part } from '../part.ts';
import { type AppFileInput, INSTALLER } from '../shape.ts';
import type { Locale } from '../words.ts';
import { TEXT as CONTENT } from './content-team.ts';
import { MAKING } from './making-words.ts';
import { date, long, step, title, who } from './plain.ts';
import { SALES } from './sales-words.ts';

/** Its own tables, then those of other applications it leans on when they are there. */
const OWN = ['orders', 'articles', 'buys', 'moves'] as const;
const GUESTS = ['clients', 'quotes', 'contents'] as const;
type Table = (typeof OWN)[number] | (typeof GUESTS)[number];
const at = (t: (typeof OWN)[number]) => OWN.indexOf(t);
const id = (t: Table) => part([...OWN, ...GUESTS].indexOf(t) + 1);
export { id as makingTable };
const AGENT = part(90);

const link = (key: string, label: string, to: Table, more: object = {}): FieldInput => ({
  kind: 'link',
  key,
  label,
  model: id(to),
  ...more,
});
const number = (key: string, label: string, more: object = {}): FieldInput => ({
  kind: 'number',
  key,
  label,
  ...more,
});
const is = (field: string, value: string) => ({ field, is: 'equal' as const, value });
const any = (field: string, value: string[]) => ({ field, is: 'any' as const, value });

type Attributions = NonNullable<AppFileInput['attributions']>;
type Definition = Attributions[number]['definition'];

export function making(locale: Locale): AppFileInput {
  const t = MAKING[locale];
  const s = SALES[locale];
  const c = CONTENT[locale];
  const d = t.does;
  const [toPlan, planned, under, delivered] = t.steps;
  const [toOrder, ordered, received, cancelled] = t.buySteps;
  const [propose, nothing] = t.whens;
  const [into, out] = t.ways;
  const live = [toPlan, planned, under];

  const fields: Record<(typeof OWN)[number], FieldInput[]> = {
    orders: [
      title(t.title),
      { kind: 'serial', key: 'number', label: t.number, prefix: 'CMD', yearly: true },
      link('client', t.client, 'clients'),
      link('quote', t.quote, 'quotes'),
      step(t.step, [...t.steps]),
      who(t.who),
      date('start', t.start),
      date('day', t.day),
      long('what', t.what),
      {
        kind: 'lines',
        key: 'supplies',
        label: t.supplies,
        columns: [
          { kind: 'link', key: 'article', label: t.article, model: id('articles'), required: true },
          { kind: 'number', key: 'quantity', label: t.quantity, required: true, min: 0 },
          { kind: 'text', key: 'note', label: t.note },
        ],
      },
    ],
    articles: [
      title(t.article),
      { kind: 'text', key: 'unit', label: t.unit },
      number('stock', t.stock, {
        calc: {
          gather: [
            { model: id('buys'), by: 'article', of: 'quantity', where: [is('step', received)] },
            { model: id('moves'), by: 'article', of: 'quantity', where: [is('way', into)] },
            {
              way: 'less',
              model: id('moves'),
              by: 'article',
              of: 'quantity',
              where: [is('way', out)],
            },
            {
              way: 'less',
              model: id('orders'),
              lines: 'supplies',
              by: 'article',
              of: 'quantity',
              where: [is('step', delivered)],
            },
          ],
        },
      }),
      number('reserved', t.reserved, {
        calc: {
          gather: [
            {
              model: id('orders'),
              lines: 'supplies',
              by: 'article',
              of: 'quantity',
              where: [any('step', live)],
            },
          ],
        },
      }),
      number('free', t.free, { calc: { do: 'subtract', of: ['stock', 'reserved'] } }),
      number('expected', t.expected, {
        calc: {
          gather: [
            {
              model: id('buys'),
              by: 'article',
              of: 'quantity',
              where: [any('step', [toOrder, ordered])],
            },
          ],
        },
      }),
      number('min', t.min, { min: 0 }),
      number('missing', t.missing, {
        min: 0,
        help: t.missingHelp,
        calc: { do: 'subtract', of: ['min', 'free', 'expected'] },
      }),
      {
        kind: 'choice',
        key: 'when',
        label: t.when,
        options: [...t.whens],
        start: { value: propose },
      },
      { kind: 'text', key: 'supplier', label: t.supplier },
    ],
    buys: [
      title(t.buy),
      link('article', t.article, 'articles', { required: true }),
      number('quantity', t.quantity, { required: true, min: 0 }),
      step(t.step, [...t.buySteps]),
      { kind: 'text', key: 'supplier', label: t.supplier },
      { kind: 'money', key: 'price', label: t.price },
      date('due', t.due),
    ],
    moves: [
      title(t.reason),
      link('article', t.article, 'articles', { required: true }),
      {
        kind: 'choice',
        key: 'way',
        label: t.way,
        options: [...t.ways],
        required: true,
      },
      number('quantity', t.quantity, { required: true, min: 0 }),
      { ...date('day', t.moved), start: { now: true } } as FieldInput,
    ],
  };
  /** Only what is read of them, or what tells them from another table. */
  const guests: Record<(typeof GUESTS)[number], { name: string; fields: FieldInput[] }> = {
    clients: {
      name: s.clients,
      fields: [
        title(s.name),
        { kind: 'text', key: 'email', label: s.email },
        long('address', s.address),
        { kind: 'text', key: 'tax_id', label: s.taxId },
      ],
    },
    quotes: {
      name: s.quotes,
      fields: [
        title(s.subject),
        link('client', s.client, 'clients'),
        step(s.step, [...s.quoteSteps]),
      ],
    },
    contents: {
      name: c.contents,
      fields: [
        title(c.title),
        { kind: 'choice', key: 'state', label: c.state, options: c.states, step: true },
        { kind: 'date', key: 'day', label: c.day },
      ],
    },
  };

  const auto = (
    name: string,
    fact: string,
    model: Table,
    where: Condition[],
    does: object,
    field?: string,
  ): Attributions[number] => ({
    definition: {
      name,
      holder: { kind: 'auto' },
      wake: { start: { on: 'record', model: id(model), where, ...(field && { field }) } },
      does: { ...does, who: INSTALLER } as Definition['does'],
      result: { fact, title: name },
    },
  });

  const file = build(
    {
      name: t.app,
      about: t.about,
      icon: 'calendar',
      holder: AGENT,
      models: [
        ...OWN.map((key) => ({
          id: id(key),
          name: t[key],
          description: t[`${key}About`],
          fields: fields[key],
          ...(key === 'orders' && { freeze: { field: 'step', at: [delivered] } }),
        })),
        ...GUESTS.map((key) => ({ id: id(key), ...guests[key], guest: true })),
      ],
      agents: [{ id: AGENT, definition: { ...t.agent, access: { level: 'write' as const } } }],
      attributions: [
        auto(
          d.order,
          'order_ready',
          'quotes',
          [is('step', s.quoteSteps[2])],
          {
            kind: 'make',
            model: id('orders'),
            values: { title: { read: 'title' }, client: { read: 'client' }, quote: { self: true } },
          },
          'step',
        ),
        auto(
          d.buy,
          'purchase_ready',
          'articles',
          [is('when', propose), { field: 'missing', is: 'over', value: 0 }],
          {
            kind: 'make',
            model: id('buys'),
            // Each time it runs low. What is proposed already is counted as expected.
            again: true,
            values: {
              title: { read: 'title' },
              article: { self: true },
              quantity: { read: 'missing' },
              supplier: { read: 'supplier' },
            },
          },
        ),
        // Someone said no: it is not said again until they wish it.
        auto(
          d.stop,
          'purchase_stopped',
          'buys',
          [is('step', cancelled)],
          { kind: 'change', by: 'article', values: { when: { value: nothing } } },
          'step',
        ),
        auto(
          d.show,
          'content_proposed',
          'orders',
          [is('step', delivered)],
          {
            kind: 'make',
            model: id('contents'),
            agree: true,
            values: { title: { read: 'title' }, state: { value: c.states[0]! } },
          },
          'step',
        ),
        {
          definition: {
            name: d.week.name,
            purpose: d.week.purpose,
            holder: { kind: 'agent', id: AGENT },
            wake: { start: { on: 'time', every: 'week', days: [1], hour: 8, zone: 'UTC' } },
            result: {
              fact: 'week_seen',
              title: d.week.result,
              fields: [
                { kind: 'text', key: 'summary', label: d.week.summary, long: true, required: true },
              ],
            },
          },
        },
      ],
      tasks: t.asks.map(([name, say, on], i) => ({
        id: part(200 + i),
        model: id(on),
        name,
        say,
      })),
      pages: [
        { name: t.home, aim: 'home', table: at('orders') },
        { name: t.orders, aim: 'steps', table: at('orders') },
        { name: t.planning, aim: 'plan', table: at('orders') },
        { name: t.articles, aim: 'list', table: at('articles') },
        { name: t.buys, aim: 'steps', table: at('buys') },
        { name: t.moves, aim: 'list', table: at('moves') },
      ],
    },
    locale,
  );

  // Where one arrives: what is late, before how much there is.
  const waits = [
    {
      name: t.late,
      model: id('orders'),
      where: [any('step', live), { field: 'day', is: 'until', value: 'today-1' }],
    },
    { name: t.open, model: id('orders'), where: [is('step', under)] },
    { name: t.toBuy, model: id('buys'), where: [is('step', toOrder)] },
    {
      name: t.out,
      model: id('articles'),
      where: [{ field: 'free', is: 'until', value: 0 }],
    },
  ].map((view, i) => ({ id: part(300 + i), view: { ...view, shape: 'number' as const } }));
  const [first, ...boards] = file.boards!;
  // What one looks for on a card, before one opens it.
  const said = new Map<string, string[]>([
    [id('orders'), ['client', 'day', 'who']],
    [id('buys'), ['quantity', 'supplier', 'due']],
  ]);
  const views = file.views!.map((v) =>
    v.view.shape === 'columns'
      ? { ...v, view: { ...v.view, fields: said.get(v.view.model) ?? [] } }
      : v,
  );
  return {
    ...file,
    views: [...waits, ...views] as AppFileInput['views'],
    boards: [
      {
        ...first!,
        tiles: [...waits.map((w) => ({ view: w.id, width: 1 })), first!.tiles.at(-1)!],
      },
      ...boards,
    ],
  };
}
