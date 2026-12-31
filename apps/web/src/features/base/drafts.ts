// Fields while they are written: one has no key until it is saved, so all is said by its draft.
import type { Condition, FieldInput, FieldKind, Freeze } from '@kete/base';
import { restarted } from '@kete/base/blocks';

type Meta = { kept?: boolean; id: string };
type LinesInput = Extract<FieldInput, { kind: 'lines' }>;
export type ColumnDraft = LinesInput['columns'][number] & Meta;
/** A field being written: its key is made from its name, once. `kept` ones keep their kind. */
export type Draft = (
  | Exclude<FieldInput, { kind: 'lines' }>
  | (Omit<LinesInput, 'columns'> & { columns: ColumnDraft[] })
) &
  Meta;
export type Of<K extends FieldKind> = Extract<Draft, { kind: K }>;

export const toDrafts = (fields: FieldInput[], kept = true): Draft[] =>
  fields.map((f) =>
    f.kind === 'lines'
      ? { ...f, kept, id: f.key, columns: f.columns.map((c) => ({ ...c, kept, id: c.key })) }
      : { ...f, kept, id: f.key },
  );
export const newDraft = (kind: FieldKind = 'text', section?: string): Draft =>
  ({
    id: crypto.randomUUID(),
    key: '',
    label: '',
    kind,
    ...(section ? { section } : {}),
  }) as Draft;
export const newColumn = (label = '', kind: ColumnDraft['kind'] = 'text'): ColumnDraft =>
  ({ id: crypto.randomUUID(), key: '', label, kind }) as ColumnDraft;

/** Accents and signs leave the key; the label keeps them. */
export function slug(text: string, taken: string[], fallback = 'field'): string {
  const plain = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+|_+$/g, '')
    .slice(0, 32);
  const start = plain || fallback;
  let key = start;
  for (let n = 2; taken.includes(key); n++) key = `${start}_${n}`;
  return key;
}

/** A line left empty is not a field. */
const named = <D extends Meta & { label: string }>(drafts: D[]) =>
  drafts.filter((d) => d.kept || d.label.trim());
/** The key each will have once saved. */
function keyed(drafts: (Meta & { key: string; label: string })[]): Map<string, string> {
  const all = named(drafts);
  const taken = all.filter((d) => d.kept).map((d) => d.key);
  return new Map(
    all.map((d) => {
      if (d.kept) return [d.id, d.key];
      const key = slug(d.key || d.label, taken);
      taken.push(key);
      return [d.id, key];
    }),
  );
}
export const keysOf = (drafts: Draft[]): Map<string, string> => keyed(drafts);

/** Half written, a condition asks nothing yet. */
export const complete = (c: Pick<Condition, 'is' | 'than' | 'value'>) =>
  ['filled', 'empty'].includes(c.is) ||
  !!c.than ||
  (c.value !== undefined && c.value !== '' && !(Array.isArray(c.value) && !c.value.length));

type Leaning = Partial<Record<'show' | 'start' | 'calc' | 'instead', unknown>> & {
  id: string;
  key: string;
};
type To = (id: string) => string | undefined;
/**
 * What a field says of the others, by another name. What names one that is gone is left out.
 * `outer`: of a column, the fields beside its lines.
 */
function said<F extends Leaning>(field: F, to: To, inLines: (id: string) => To, outer = to): F {
  const { show, start, calc, instead, ...rest } = field as Leaning & {
    show?: Extract<Draft, { kind: 'text' }>['show'];
    start?: Of<'text'>['start'];
    calc?: Of<'number'>['calc'] | Of<'lines'>['calc'] | { share: string; by: string };
    instead?: string;
  };
  const next: Record<string, unknown> = { ...rest };
  const asked = show?.flatMap((c) => {
    const field = to(c.field);
    const whole = c.is === 'empty' || c.is === 'filled' || String(c.value ?? '') !== '';
    return field && whole ? [{ ...c, field }] : [];
  });
  if (asked?.length) next['show'] = asked;
  if (start && 'by' in start) {
    const by = to(start.by);
    if (by && start.read) next['start'] = { ...start, by };
  } else if (start && !('value' in start && String(start.value) === '')) next['start'] = start;
  if (calc && 'sum' in calc) {
    const sum = to(calc.sum);
    const of = inLines(calc.sum)(calc.of);
    if (sum && of) next['calc'] = { sum, of };
  } else if (calc && 'share' in calc) {
    const [share, by] = [outer(calc.share), to(calc.by)];
    if (share && by) next['calc'] = { share, by };
  } else if (calc && 'group' in calc) {
    const own = inLines(field.id);
    const [group, by, from] = [to(calc.group), own(calc.by), inLines(calc.group)];
    const take = calc.take.flatMap((one) => {
      const [as, read, whole] = [own(one.as), from(one.from), one.whole && to(one.whole)];
      return as && read ? [{ as, from: read, ...(whole && { whole }) }] : [];
    });
    if (group && by) next['calc'] = { group, by, take };
  } else if (calc && 'gather' in calc) {
    // Said in the keys of other tables, that are kept already.
    const gather = calc.gather.map((g) => ({
      ...g,
      where: (g.where ?? []).filter((c) => complete(c as Condition)),
    }));
    next['calc'] = { gather };
  } else if (calc) {
    const of = calc.of.map((p) => (typeof p === 'number' ? p : to(p)));
    if (!of.includes(undefined)) next['calc'] = { ...calc, of };
  }
  const over = instead && to(instead);
  if (over && next['calc']) next['instead'] = over;
  return next as F;
}
const bare = <D extends Meta>({ kept: _, id: __, ...rest }: D) => rest;

export function fromDrafts(drafts: Draft[]): FieldInput[] {
  const keys = keysOf(drafts);
  const columnsOf = (id: string) => {
    const lines = drafts.find((d) => d.id === id);
    const inside = lines?.kind === 'lines' ? keyed(lines.columns) : new Map<string, string>();
    return (column: string) => inside.get(column);
  };
  const none = () => () => undefined;
  const options = <T extends { kind: string }>(f: T): T =>
    f.kind === 'choice' && 'options' in f
      ? restarted({ ...f, options: (f.options as string[]).map((o) => o.trim()).filter(Boolean) })
      : f;
  return named(drafts).map((d) => {
    const field = { ...bare(said(d, (id) => keys.get(id), columnsOf)), key: keys.get(d.id)! };
    if (d.kind !== 'lines') return options(field as FieldInput);
    const inside = columnsOf(d.id);
    return {
      ...field,
      columns: named(d.columns).map((c) =>
        options({ ...bare(said(c, inside, none, (id) => keys.get(id))), key: inside(c.id)! }),
      ),
    } as FieldInput;
  });
}

/** From which steps nothing changes any more, by drafts too. */
export function fromFreeze(freeze: Freeze | null, drafts: Draft[]): Freeze | undefined {
  const keys = keysOf(drafts);
  const field = freeze && keys.get(freeze.field);
  const step = drafts.find((d) => d.id === freeze?.field);
  const at = freeze?.at.filter((o) => step?.kind === 'choice' && step.options.includes(o)) ?? [];
  if (!field || !at.length) return undefined;
  return { field, at, open: freeze.open.flatMap((id) => keys.get(id) ?? []) };
}

export interface Section {
  name: string;
  drafts: Draft[];
}
/** The fields as they are shown: those of no section first. */
export function sectioned<F extends { section?: string | undefined }>(
  fields: F[],
): { name: string; fields: F[] }[] {
  const all = new Map<string, F[]>([['', []]]);
  for (const f of fields) {
    const name = f.section ?? '';
    all.set(name, [...(all.get(name) ?? []), f]);
  }
  return [...all].flatMap(([name, list]) => (list.length ? [{ name, fields: list }] : []));
}
