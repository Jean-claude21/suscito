// Sections made ready: fields and their rules, placed in any model in one gesture, then changed at will.
// Only data and one pure function: a browser places them as a server does.
import type { Field, FieldInput } from './fields.ts';
import { readsOf } from './form.ts';
import type { Rule } from './rules.ts';

export type BlockField = Exclude<FieldInput, never>;
export interface Block {
  /** Of ours, a word; of a company, the id it was kept under. */
  id: string;
  name: string;
  about: string;
  fields: BlockField[];
  rules: Rule[];
  /** A field of the block that an amount already worked out in the model replaces. */
  instead?: string;
}

/** A key of the block, and what else of the field names another. */
const renamed = (field: BlockField, to: (key: string) => string): BlockField => {
  const f = { ...field, key: to(field.key) } as Record<string, unknown> & BlockField;
  if (field.show) f.show = field.show.map((c) => ({ ...c, field: to(c.field) }));
  const start = 'start' in field ? field.start : undefined;
  if (start && 'by' in start) Object.assign(f, { start: { ...start, by: to(start.by) } });
  const calc = 'calc' in field ? field.calc : undefined;
  // What is gathered leads to the table it comes from: elsewhere, it is written by hand.
  if (calc && 'gather' in calc) delete f['calc'];
  else if (calc)
    Object.assign(f, {
      calc:
        'sum' in calc
          ? { ...calc, sum: to(calc.sum) }
          : 'group' in calc
            ? {
                ...calc,
                group: to(calc.group),
                take: calc.take.map((t) => ({ ...t, ...(t.whole && { whole: to(t.whole) }) })),
              }
            : { ...calc, of: calc.of.map((p) => (typeof p === 'number' ? p : to(p))) },
    });
  if (field.kind === 'lines')
    Object.assign(f, {
      columns: field.columns.map((c) =>
        'calc' in c && c.calc && 'share' in c.calc
          ? { ...c, calc: { ...c.calc, share: to(c.calc.share) } }
          : c,
      ),
    });
  if ('instead' in field && field.instead) Object.assign(f, { instead: to(field.instead) });
  return f;
};

const free = (wanted: string, taken: Set<string>, join: string, most: number) => {
  let found = wanted;
  for (let n = 2; taken.has(found); n++) {
    const end = `${join}${n}`;
    found = `${wanted.slice(0, most - end.length)}${end}`;
  }
  return found;
};

const inCurrency = (f: BlockField, currency: string): BlockField => {
  if (f.kind === 'money') return { ...f, currency };
  if (f.kind !== 'lines') return f;
  return { ...f, columns: f.columns.map((c) => (c.kind === 'money' ? { ...c, currency } : c)) };
};

/** What a block adds to these fields: nothing there is touched, and no key is taken twice. */
export function placeBlock(
  existing: (BlockField & { archived?: boolean })[],
  block: Pick<Block, 'name' | 'fields' | 'rules' | 'instead'>,
  {
    currency,
    newKey = () => crypto.randomUUID(),
  }: { currency?: string; newKey?: () => string } = {},
): { section: string; fields: BlockField[]; rules: Rule[] } {
  const live = existing.filter((f) => !f.archived);
  const taken = new Set(existing.map((f) => f.key));
  const worked = block.instead
    ? live.findLast((f) => f.kind === 'money' && f.calc && !f.show)
    : undefined;
  const kept = block.fields.filter((f) => !worked || f.key !== block.instead);
  const names = new Map<string, string>();
  if (worked) names.set(block.instead!, worked.key);
  for (const f of kept) {
    const key = free(f.key, taken, '_', 40);
    taken.add(key);
    names.set(f.key, key);
  }
  const to = (key: string) => names.get(key) ?? key;
  const section = free(block.name, new Set(live.flatMap((f) => f.section ?? [])), ' ', 60);
  const own = worked?.kind === 'money' ? worked.currency : undefined;
  const money = own ?? currency;
  return {
    section,
    fields: kept.map((f) => {
      const next = { ...renamed(f, to), section };
      return money ? inCurrency(next, money) : next;
    }),
    rules: block.rules.map((r) => ({
      ...r,
      key: newKey(),
      when: r.when.map((c) => ({ ...c, field: to(c.field), ...(c.than && { than: to(c.than) }) })),
      hold: r.hold.map((c) => ({ ...c, field: to(c.field), ...(c.than && { than: to(c.than) }) })),
    })),
  };
}

/** Its choices were changed: it begins by the first of them when the one it began by is gone. */
export function restarted<F extends { kind: string }>(field: F): F {
  const { kind, options, start } = field as F & {
    options?: unknown[];
    start?: { value?: unknown };
  };
  if (kind !== 'choice' || !Array.isArray(options) || start?.value === undefined) return field;
  const wanted = [start.value].flat();
  if (wanted.every((v) => options.includes(v))) return field;
  const first = options[0];
  return { ...field, start: { value: Array.isArray(start.value) ? [first] : first } };
}

/** Fields that stand by themselves: what leaned on a field left behind no longer does. */
export function detached(fields: BlockField[]): BlockField[] {
  const here = new Set(fields.map((f) => f.key));
  return fields.map((field) => {
    const f = { ...field } as BlockField & Record<string, unknown>;
    delete f.section;
    if (field.show?.some((c) => !here.has(c.field))) delete f.show;
    const start = 'start' in field ? field.start : undefined;
    if (start && 'by' in start && !here.has(start.by)) delete (f as { start?: unknown }).start;
    const calc = 'calc' in field ? field.calc : undefined;
    // What leads to one table says nothing of another.
    if (calc && 'gather' in calc) delete (f as { calc?: unknown }).calc;
    if ('instead' in field && field.instead && !here.has(field.instead))
      delete (f as { instead?: unknown }).instead;
    const reads = readsOf(field as Field);
    if (reads.some((p) => typeof p === 'string' && !here.has(p)))
      delete (f as { calc?: unknown }).calc;
    return f as BlockField;
  });
}

type Said = readonly [fr: string, en: string];

/** Those anyone needs, in the language of who places them. */
export function READY_BLOCKS(lang: 'fr' | 'en'): Block[] {
  const s = (...said: Said) => said[lang === 'fr' ? 0 : 1];
  const waiting = s('En attente', 'Waiting');
  return [
    {
      id: 'contact',
      name: s('Coordonnées', 'Contact details'),
      about: s('E-mail, téléphone, site', 'E-mail, phone, website'),
      rules: [],
      fields: [
        { kind: 'text', key: 'email', label: s('E-mail', 'E-mail'), format: 'email' },
        { kind: 'text', key: 'phone', label: s('Téléphone', 'Phone'), format: 'phone' },
        { kind: 'text', key: 'website', label: s('Site', 'Website'), format: 'url' },
      ],
    },
    {
      id: 'address',
      name: s('Adresse', 'Address'),
      about: s('Rue, code postal, ville, pays', 'Street, postal code, city, country'),
      rules: [],
      fields: [
        { kind: 'text', key: 'street', label: s('Rue', 'Street') },
        { kind: 'text', key: 'postal_code', label: s('Code postal', 'Postal code') },
        { kind: 'text', key: 'city', label: s('Ville', 'City') },
        { kind: 'text', key: 'country', label: s('Pays', 'Country') },
      ],
    },
    {
      id: 'follow_up',
      name: s('Suivi', 'Follow-up'),
      about: s('Étape, responsable, échéance', 'Step, who answers for it, due date'),
      rules: [],
      fields: [
        {
          kind: 'choice',
          key: 'step',
          label: s('Étape', 'Step'),
          options: [s('À faire', 'To do'), s('En cours', 'In progress'), s('Terminé', 'Done')],
          step: true,
          start: { value: s('À faire', 'To do') },
        },
        { kind: 'who', key: 'owner', label: s('Responsable', 'Owner'), start: { now: true } },
        { kind: 'date', key: 'due', label: s('Échéance', 'Due') },
      ],
    },
    {
      id: 'period',
      name: s('Période', 'Period'),
      about: s('Début et fin, qui se suivent', 'A start and an end that follow'),
      rules: [
        {
          key: 'period',
          name: s('La fin ne vient pas avant le début.', 'The end does not come before the start.'),
          when: [],
          hold: [{ field: 'end', is: 'from', than: 'start' }],
        },
      ],
      fields: [
        { kind: 'date', key: 'start', label: s('Début', 'Start') },
        { kind: 'date', key: 'end', label: s('Fin', 'End') },
      ],
    },
    {
      id: 'decision',
      name: s('Décision', 'Decision'),
      about: s('Avis, par qui, quand, pourquoi', 'The answer, by whom, when, why'),
      rules: [],
      fields: [
        {
          kind: 'choice',
          key: 'decision',
          label: s('Avis', 'Answer'),
          options: [waiting, s('Accepté', 'Accepted'), s('Refusé', 'Refused')],
          step: true,
          start: { value: waiting },
        },
        ...(
          [
            { kind: 'who', key: 'decided_by', label: s('Décidé par', 'Decided by') },
            { kind: 'date', key: 'decided_on', label: s('Décidé le', 'Decided on') },
            { kind: 'text', key: 'decision_reason', label: s('Raison', 'Reason'), long: true },
          ] as const
        ).map((f): BlockField => ({
          ...f,
          show: [
            {
              field: 'decision',
              is: 'any',
              value: [s('Accepté', 'Accepted'), s('Refusé', 'Refused')],
            },
          ],
        })),
      ],
    },
    {
      id: 'number',
      name: s('Numéro', 'Number'),
      about: s('Un numéro qui se suit, et la date', 'A number that follows on, and the date'),
      rules: [],
      fields: [
        {
          kind: 'serial',
          key: 'number',
          label: s('Numéro', 'Number'),
          prefix: s('N', 'N'),
          yearly: true,
        },
        { kind: 'date', key: 'issued_on', label: s('Date', 'Date'), start: { now: true } },
      ],
    },
    {
      id: 'lines',
      name: s('Lignes et total', 'Lines and total'),
      about: s(
        'Quantités, prix, taxe, total calculé',
        'Quantities, prices, tax, a total worked out',
      ),
      rules: [],
      fields: [
        {
          kind: 'lines',
          key: 'lines',
          label: s('Lignes', 'Lines'),
          columns: [
            { kind: 'text', key: 'item', label: s('Désignation', 'Item'), required: true },
            { kind: 'number', key: 'quantity', label: s('Quantité', 'Quantity'), required: true },
            {
              kind: 'money',
              key: 'price',
              label: s('Prix unitaire', 'Unit price'),
              required: true,
            },
            {
              kind: 'money',
              key: 'amount',
              label: s('Montant', 'Amount'),
              calc: { do: 'multiply', of: ['quantity', 'price'] },
              total: true,
            },
          ],
        },
        {
          kind: 'money',
          key: 'subtotal',
          label: s('Total hors taxe', 'Total before tax'),
          calc: { sum: 'lines', of: 'amount' },
        },
        {
          kind: 'number',
          key: 'tax_rate',
          label: s('Taux de taxe', 'Tax rate'),
          unit: '%',
          min: 0,
          max: 100,
          start: { value: 0 },
        },
        {
          kind: 'money',
          key: 'tax',
          label: s('Taxe', 'Tax'),
          calc: { do: 'multiply', of: ['subtotal', 'tax_rate', 0.01] },
        },
        {
          kind: 'money',
          key: 'total',
          label: s('Total à payer', 'Total to pay'),
          calc: { do: 'add', of: ['subtotal', 'tax'] },
        },
      ],
    },
    {
      id: 'payment',
      name: s('Paiement', 'Payment'),
      about: s('Reçu, quand, comment, reste dû', 'Received, when, how, what is left'),
      rules: [],
      instead: 'to_pay',
      fields: [
        { kind: 'money', key: 'to_pay', label: s('Montant à payer', 'Amount to pay') },
        { kind: 'money', key: 'paid', label: s('Montant reçu', 'Amount received') },
        {
          kind: 'date',
          key: 'paid_on',
          label: s('Reçu le', 'Received on'),
          show: [{ field: 'paid', is: 'filled' }],
        },
        {
          kind: 'choice',
          key: 'paid_by',
          label: s('Moyen', 'Means'),
          options: [
            s('Virement', 'Transfer'),
            s('Carte', 'Card'),
            s('Espèces', 'Cash'),
            s('Chèque', 'Cheque'),
            s('Mobile', 'Mobile'),
          ],
          show: [{ field: 'paid', is: 'filled' }],
        },
        {
          kind: 'money',
          key: 'left',
          label: s('Reste dû', 'Left to pay'),
          calc: { do: 'subtract', of: ['to_pay', 'paid'] },
        },
      ],
    },
  ];
}
