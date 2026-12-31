// The tables of « Sales »: what each holds, and what is worked out in it.
import type { FieldInput } from '@kete/base';
import { part } from '../part.ts';
import type { Locale } from '../words.ts';
import { date, long, step, title, who } from './plain.ts';
import { SALES } from './sales-words.ts';

export const TABLES = [
  'clients',
  'contacts',
  'deals',
  'catalogue',
  'quotes',
  'invoices',
  'payments',
  'credits',
] as const;
export type Table = (typeof TABLES)[number];
export const at = (t: Table) => TABLES.indexOf(t);
export const id = (t: Table) => part(at(t) + 1);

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
export const is = (field: string, value: string) => ({ field, is: 'equal' as const, value });

export function salesFields(locale: Locale): Record<Table, FieldInput[]> {
  const t = SALES[locale];
  const [, , , lost] = t.dealSteps;
  const [, sent, accepted, refused] = t.quoteSteps;
  const [, gone, paid] = t.invoiceSteps;
  const [, credited] = t.creditSteps;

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
  /** A part of a whole takes its share of each rate, to the last cent. */
  const byRate: FieldInput = {
    kind: 'lines',
    key: 'by_rate',
    label: t.byRate,
    columns: [
      { kind: 'number', key: 'rate', label: t.rate, unit: '%' },
      { kind: 'money', key: 'net', label: t.base },
      { kind: 'money', key: 'tax', label: t.taxes },
    ],
    calc: {
      group: 'lines',
      by: 'rate',
      take: [
        { as: 'rate', from: 'rate' },
        { as: 'net', from: 'amount', whole: 'net' },
        { as: 'tax', from: 'taxes', whole: 'tax' },
      ],
    },
  };
  const ofPart = { show: [{ field: 'part', is: 'filled' as const }] };
  /** Of an invoice as of what corrects it. */
  const amounts: FieldInput[] = [
    money('own_net', t.ownNet, ofPart),
    money('own_tax', t.ownTax, ofPart),
    money('net', t.net, { calc: { sum: 'lines', of: 'amount' }, instead: 'own_net' }),
    money('tax', t.tax, { calc: { sum: 'lines', of: 'taxes' }, instead: 'own_tax' }),
    byRate,
    money('total', t.total, { calc: { do: 'add', of: ['net', 'tax'] } }),
  ];
  const whenParts = { show: [{ field: 'parts', is: 'filled' as const }] };
  return {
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
      byRate,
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
      date('delivered', t.delivered),
      { kind: 'text', key: 'part', label: t.partOf },
      lines,
      ...amounts,
      money('credited', t.credited, {
        calc: {
          gather: [
            { model: id('credits'), by: 'invoice', of: 'total', where: [is('step', credited)] },
          ],
        },
      }),
      money('paid', t.paid, {
        calc: { gather: [{ model: id('payments'), by: 'invoice', of: 'amount' }] },
      }),
      money('left', t.left, { calc: { do: 'subtract', of: ['total', 'paid', 'credited'] } }),
      long('terms', t.terms),
      long('reminder', t.reminder),
      date('reminded', t.reminded),
    ],
    credits: [
      title(t.subject),
      {
        kind: 'serial',
        key: 'number',
        label: t.number,
        prefix: 'AVO',
        yearly: true,
        show: [is('step', credited)],
      },
      link('invoice', t.corrected, 'invoices', { required: true }),
      link('client', t.client, 'clients', { required: true, ...pulled('client', 'invoice') }),
      step(t.step, [...t.creditSteps]),
      sentOn([credited]),
      long('why', t.why),
      { kind: 'text', key: 'part', label: t.partOf },
      lines,
      ...amounts,
    ],
    payments: [
      title(t.reference),
      link('invoice', t.invoice, 'invoices', { required: true }),
      money('amount', t.amount, { required: true }),
      { ...date('received', t.received), required: true, start: { now: true } } as FieldInput,
      { kind: 'choice', key: 'way', label: t.way, options: [...t.ways] },
    ],
  };
}
