// From a record to a document: only what whoever makes it sees, as it is written, and nothing worked out here.
import {
  type Access,
  type Base,
  type Entry,
  type Field,
  isShown,
  type Model,
  serialOf,
  type Value,
} from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import type { Files } from '@kete/files';
import { type Fact, type Paper, type Part, picture } from '@kete/paper';
import type { Letterhead, PaperOf } from './settings.ts';

const SAID = {
  fr: { to: 'Pour', yes: 'Oui', no: 'Non' },
  en: { to: 'To', yes: 'Yes', no: 'No' },
};
type Lang = Letterhead['lang'];
type Lines = Extract<Field, { kind: 'lines' }>;
type Row = Record<string, Value>;

/** A value as one reads it, in the language of the document. */
function said(
  f: { kind: string; time?: boolean; unit?: string | undefined },
  value: Value | undefined,
  lang: Lang,
  names: Map<string, string>,
): string {
  if (value === undefined) return '';
  switch (f.kind) {
    case 'money': {
      const { amount, currency } = value as { amount: string; currency: string };
      // As text: an amount never goes through a number that rounds.
      return new Intl.NumberFormat(lang, { style: 'currency', currency }).format(
        amount as `${number}`,
      );
    }
    case 'number': {
      const n = new Intl.NumberFormat(lang, { maximumFractionDigits: 6 }).format(value as number);
      return f.unit ? `${n}\u00a0${f.unit}` : n;
    }
    case 'date': {
      const text = String(value);
      return new Date(`${text.length > 10 ? text : `${text}T00:00`}Z`).toLocaleString(lang, {
        dateStyle: 'long',
        ...(text.length > 10 && { timeStyle: 'short' }),
        timeZone: 'UTC',
      });
    }
    case 'checkbox':
      return SAID[lang][value ? 'yes' : 'no'];
    case 'link':
    case 'who':
      return [value]
        .flat()
        .flatMap((id) => names.get(String(id)) ?? [])
        .join(', ');
    default:
      return Array.isArray(value) ? value.join(', ') : String(value);
  }
}
/** What other records come to, when there are none: a line that says zero says nothing. */
const isNothing = (f: Field, values: Entry['values']) => {
  if (!('calc' in f && f.calc && 'gather' in f.calc)) return false;
  const value = values[f.key];
  return !Number(typeof value === 'object' && 'amount' in value ? value.amount : value);
};
const counts = (kind: string) => kind === 'number' || kind === 'money';
const readBy = (f: Field): string[] => {
  const calc = 'calc' in f ? f.calc : undefined;
  return calc && 'do' in calc ? calc.of.filter((p) => typeof p === 'string') : [];
};

export interface Described {
  paper: Paper;
  /** What the file is called. */
  name: string;
  /** Where the one it is for is written to, when their record says it. */
  email: string | null;
  /** The fields it shows, and the record of whom it is for: who may not see them may not open it. */
  shows: string[];
  forId: string | null;
  model: string;
}

export async function describe(
  tx: Scoped,
  { base, files }: { base: Base; files: Files },
  access: Access,
  record: string,
  settings: PaperOf,
  head: Letterhead,
  company: string,
): Promise<Described> {
  const entry = await base.get(tx, access, record);
  const models = await base.models(tx, access);
  const model = models.find((m) => m.id === entry.model);
  if (!model) throw new KeteError('model_unknown', 404);
  const { lang } = head;
  const { values } = entry;
  const live = model.fields.filter((f) => !f.archived) as Field[];
  const chosen = settings.fields
    .flatMap((key) => live.find((f) => f.key === key) ?? [])
    .filter((f) => values[f.key] !== undefined && isShown(f, values) && !isNothing(f, values));
  const to = live.find((f) => f.key === settings.to && values[f.key] !== undefined);
  const names = await namesOf(tx, models, live, entry);
  const show = (f: Field) => said(f as Parameters<typeof said>[0], values[f.key], lang, names);

  /** What is worked out, and what it is worked out from, goes with the totals. */
  const worked = new Set(
    chosen.flatMap((f) => ('calc' in f && f.calc ? [f.key, ...readBy(f)] : [])),
  );
  const inner = new Set(chosen.flatMap(readBy));
  const sums = chosen.filter((f) => counts(f.kind) && worked.has(f.key));
  const last = sums.filter((f) => !inner.has(f.key)).at(-1);

  const beside: Fact[] = [];
  const parts: Part[] = [];
  for (const f of chosen) {
    if (sums.includes(f)) continue;
    if (f.kind === 'lines') {
      parts.push(table(f, values[f.key] as Row[], lang, names));
      continue;
    }
    const value = show(f);
    if (!value) continue;
    if (f.kind === 'date' && beside.length < 4) beside.push({ label: f.label, value });
    else if (f.kind === 'text' && f.long) parts.push({ kind: 'text', label: f.label, text: value });
    else {
      const before = parts.at(-1);
      if (before?.kind === 'facts') before.facts.push({ label: f.label, value });
      else parts.push({ kind: 'facts', facts: [{ label: f.label, value }] });
    }
  }
  const recalled =
    settings.earlier && (await before(tx, base, access, entry, live, settings.earlier));
  if (recalled?.rows.length) {
    const { fields, rows } = recalled;
    parts.push({
      kind: 'table',
      label: settings.earlier!.label,
      head: fields.map((f) => ({ text: f.label, right: counts(f.kind) })),
      rows: rows.map((r) =>
        fields.map((f) => said(f as Parameters<typeof said>[0], r[f.key], lang, names)),
      ),
    });
  }
  const them = to && (await whom(tx, base, access, models, String([values[to.key]].flat()[0])));
  const serial = live.find((f) => f.kind === 'serial');
  const number =
    serial && values[serial.key] !== undefined ? String(values[serial.key]) : undefined;
  const logo = head.logo && (await files.bytes(tx, head.logo).catch(() => undefined));
  const foot = settings.end.trim();
  return {
    paper: {
      lang,
      color: head.color,
      from: { name: head.name || company, logo: logo ? picture(logo) : undefined },
      title: settings.title,
      number,
      ...(them && { to: { label: SAID[lang].to, name: them.name, lines: them.lines } }),
      beside,
      subject: entry.title,
      parts,
      totals: sums.map((f) => ({
        label: f.label,
        value: show(f),
        ...(f === last && sums.length > 1 && { strong: true }),
      })),
      ...(foot && { end: foot }),
      sign: settings.sign,
      foot: head.foot,
    },
    name: `${[settings.title, number ?? entry.title].join(' ')}.pdf`,
    email: them?.email ?? null,
    forId: them?.id ?? null,
    model: model.id,
    shows: [
      ...chosen.map((f) => f.key),
      ...(to ? [to.key] : []),
      ...(recalled ? [settings.earlier!.by, ...recalled.fields.map((f) => f.key)] : []),
    ],
  };
}

/** Those of the same table that lead to the same record, and were numbered before this one. */
async function before(
  tx: Scoped,
  base: Base,
  access: Access,
  entry: Entry,
  live: Field[],
  { by, fields }: NonNullable<PaperOf['earlier']>,
) {
  const serial = live.find((f) => f.kind === 'serial');
  const [link, own] = [entry.values[by], serial && entry.values[serial.key]];
  const chosen = fields.flatMap((key) => live.find((f) => f.key === key) ?? []);
  if (!serial || !link || !own || !chosen.length) return { fields: chosen, rows: [] };
  const { records } = await base.list(tx, access, {
    model: entry.model,
    where: [{ field: by, is: 'equal', value: String(link) }],
    limit: 100,
  });
  const rank = (values: Entry['values']) => String(values[serial.key] ?? '');
  const order = new Intl.Collator('en', { numeric: true }).compare;
  return {
    fields: chosen,
    rows: records
      .filter((r) => r.id !== entry.id && rank(r.values) && order(rank(r.values), String(own)) < 0)
      .sort((a, b) => order(rank(a.values), rank(b.values)))
      .map((r) => r.values as Row),
  };
}

function table(f: Lines, rows: Row[], lang: Lang, names: Map<string, string>): Part {
  // A column nobody filled says nothing.
  const columns = f.columns.filter((c) => rows.some((r) => r[c.key] !== undefined));
  return {
    kind: 'table',
    label: f.label,
    head: columns.map((c) => ({ text: c.label, right: counts(c.kind) })),
    rows: rows.map((r) =>
      columns.map((c) => said(c as Parameters<typeof said>[0], r[c.key], lang, names)),
    ),
  };
}

/** Whom it is for, as far as whoever makes it may read their record. */
async function whom(tx: Scoped, base: Base, access: Access, models: Model[], id: string) {
  const entry = await base.get(tx, access, id).catch(() => undefined);
  if (!entry) return undefined;
  const fields = models.find((m) => m.id === entry.model)?.fields ?? [];
  const texts = fields.flatMap((f) => {
    const value = entry.values[f.key];
    if (f.archived || f.key === 'title' || typeof value !== 'string') return [];
    // An address is long or short, and is several lines.
    if (f.kind !== 'text' || value.length > 200) return [];
    return [{ value, email: f.format === 'email' || /^\S+@\S+\.\S+$/.test(value) }];
  });
  return {
    id: entry.id,
    name: entry.title,
    lines: texts.slice(0, 5).map((x) => x.value),
    email: texts.find((x) => x.email)?.value ?? null,
  };
}

/** The names of what this record leads to; one that is numbered is told by its number first. */
async function namesOf(tx: Scoped, models: Model[], fields: Field[], { values }: Entry) {
  const ids = fields.flatMap((f): unknown[] => {
    const value = values[f.key];
    if (value === undefined) return [];
    if (f.kind === 'link' || f.kind === 'who') return [value].flat();
    if (f.kind !== 'lines') return [];
    return (value as Row[]).flatMap((r) =>
      f.columns.flatMap((c) => (c.kind === 'link' && r[c.key] ? [r[c.key]] : [])),
    );
  });
  const { rows } = await tx.query<{ id: string; name: string }>(
    `select id::text, concat_ws(' · ', values ->> ($2::jsonb ->> model_id::text), title) as name
       from records where id::text = any($1)
       and kete_reaches(kete_reach(), model_id, values, made_by)
     union all
     select a.id::text, a.name from members m join accounts a on a.id = m.account_id
       where m.company_id = kete_space() and a.id::text = any($1)
     union all
     select id::text, name from agents where space_id = kete_space() and id::text = any($1)`,
    [
      ids.map(String),
      JSON.stringify(Object.fromEntries(models.map((m) => [m.id, serialOf(m.fields)]))),
    ],
  );
  return new Map(rows.map((r) => [r.id, r.name]));
}
