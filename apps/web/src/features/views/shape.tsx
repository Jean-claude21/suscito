import type { Condition, Field, Value } from '@kete/base';
import {
  addDays,
  addMonths,
  arranged,
  Calendar,
  Chart,
  Column,
  type ColumnHead,
  Columns,
  type Draw,
  Figure,
  Gallery,
  Months,
  type Order,
  sayFigure,
  saySpan,
  SPAN,
  Table,
  Timeline,
  today,
  weeksOf,
} from '@kete/displays';
import type { View } from '@kete/views';
import { Button, Empty, Loading, Problem, tell } from '@kete/ui';
import { useState } from 'react';
import {
  client,
  type EntryJ,
  type ModelJ,
  useCompany,
  useRecords,
  useSummary,
  useTitles,
  useWrite,
} from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { useMay } from '../../shared/rights.ts';
import { live, Shown, useUndo } from '../base/index.ts';
import { inColumn, partOf } from './fits.ts';
import { AsLines, Foot } from './lines.tsx';

export interface ShapeProps {
  view: View;
  model: ModelJ;
  onOpen(record: string): void;
  /** Shows the records behind a part of a chart, or behind a number. */
  onPart(key: string | null | undefined): void;
  onOrder?: (order: Order) => void;
  opened?: string | undefined;
  /** Among others, on a board. */
  small?: boolean;
}
/** Beyond, a month is not read on a screen: it says so. */
const MANY = 200;

/** Any view, in its shape. */
export function Shape(props: ShapeProps) {
  switch (props.view.shape) {
    case 'columns':
      return <InColumns {...props} />;
    case 'calendar':
    case 'timeline':
      return <InTime {...props} />;
    case 'chart':
      return <AsChart {...props} />;
    case 'number':
      return <AsNumber {...props} />;
    case 'list':
      return <AsLines {...props} />;
    default:
      return <AsList {...props} />;
  }
}

export function useDraw(): Draw {
  const { path } = useCompany();
  return {
    value: (field, value) => <Shown field={field} value={value} brief />,
    picture: (file) => `${path}/files/${file}`,
  };
}
/** What is worked out only to work out another: the parts of a sum, a rate. */
const inner = (fields: Field[]) =>
  new Set(
    fields.flatMap((f) => {
      const calc = 'calc' in f ? f.calc : undefined;
      return calc && 'do' in calc && calc.do !== 'subtract' ? calc.of : [];
    }),
  );
/** What one looks for first in a list: how far it is, what it comes to, whose it is, its number. */
const counts = (f: Field) =>
  (f.kind === 'choice' && f.step) ||
  ('calc' in f && f.calc) ||
  f.kind === 'link' ||
  f.kind === 'serial';

/** The chosen fields, in the order they were chosen; or, if short enough, what counts most. */
export function shownFields(view: View, fields: Field[]): Field[] {
  const chosen = view.fields.flatMap((key) => fields.find((f) => f.key === key) ?? []);
  if (chosen.length) return chosen;
  const short = fields.filter(
    (f) =>
      f.key !== 'title' && !(f.kind === 'text' && f.long) && !['file', 'lines'].includes(f.kind),
  );
  return most(short, fields, view.shape === 'table' ? 5 : 2);
}
function most(short: Field[], fields: Field[], n: number): Field[] {
  if (short.length <= n) return short;
  const parts = inner(fields);
  const rank = (f: Field) => (parts.has(f.key) ? 2 : counts(f) ? 0 : 1);
  const kept = [...short].sort((a, b) => rank(a) - rank(b)).slice(0, n);
  return short.filter((f) => kept.includes(f));
}
/** What says the most of a record in a line, where nothing in it can be followed. */
export const fieldsThatCount = (fields: Field[]) =>
  most(
    fields.filter(
      (f) =>
        f.key !== 'title' &&
        !(f.kind === 'text' && f.long) &&
        !['file', 'lines', 'link', 'person'].includes(f.kind),
    ),
    fields,
    2,
  );
export const asked = (view: View) => ({
  model: view.model,
  where: view.where,
  order: view.order ?? { by: 'created', down: true },
});

function AsList({ view, model, onOpen, onOrder, opened, small }: ShapeProps) {
  const fields = live(model);
  const draw = useDraw();
  const list = useRecords({ ...asked(view), ...(small ? { limit: 12 } : {}) });
  const rows = list.data?.pages.flatMap((p) => p.records) ?? [];
  if (list.error) return <Problem error={list.error} retry={() => void list.refetch()} />;
  if (list.isPending) return <Loading />;
  if (!rows.length) return <Empty>{t(view.where.length ? 'nothing_found' : 'no_record')}</Empty>;
  const shown = shownFields(view, fields);
  return (
    <>
      {view.shape === 'gallery' ? (
        <Gallery
          rows={rows}
          cover={fields.find((f) => f.key === view.cover)}
          fields={shown}
          draw={draw}
          onOpen={onOpen}
        />
      ) : (
        <Table
          name={view.name || model.name}
          fields={[
            fields.find((f) => f.key === 'title')!,
            ...shown.filter((f) => f.key !== 'title'),
          ]}
          rows={rows}
          draw={draw}
          order={view.order}
          onOrder={onOrder}
          onOpen={onOpen}
          opened={opened}
        />
      )}
      {!small && <Foot view={view} model={model} />}
      {list.hasNextPage && (
        <Button busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          {t('more_rows')}
        </Button>
      )}
    </>
  );
}

interface Moving {
  row: EntryJ;
  value: Value | null;
}
/**
 * Writes one field of a record by moving it. It is shown in its place at once, and goes back if the
 * write is refused; whoever moved it can take it back.
 */
function useMove(field: Field, model: ModelJ) {
  const { id: company } = useCompany();
  const mayMove = useMay().write(model.id);
  const [moving, setMoving] = useState<Record<string, Moving>>({});
  const write = useWrite();
  const undo = useUndo();
  const find = (id: string) => {
    for (const [, data] of client.getQueriesData<{ pages?: { records: EntryJ[] }[] }>({
      queryKey: [company, 'records'],
    }))
      for (const page of data?.pages ?? []) {
        const row = page.records.find((r) => r.id === id);
        if (row) return row;
      }
    return undefined;
  };
  async function move(id: string, value: Value | null) {
    const row = moving[id]?.row ?? find(id);
    if (!row || (row.values[field.key] ?? null) === value) return;
    setMoving((all) => ({ ...all, [id]: { row, value } }));
    try {
      const change = await write.mutateAsync({
        ops: [
          {
            kind: 'record.update',
            record: id,
            values: { [field.key]: value },
            expect: row.version,
          },
        ],
      });
      tell(t('moved'), () => undo.mutate(change.id));
    } catch {
      // Said already. It goes back where it was.
    }
    setMoving((all) => Object.fromEntries(Object.entries(all).filter(([one]) => one !== id)));
  }
  /** The records of a place, with those that come and without those that leave. */
  const placed = (rows: EntryJ[], here: (value: Value | null) => boolean): EntryJ[] => [
    ...Object.values(moving)
      .filter((m) => here(m.value) && !rows.some((r) => r.id === m.row.id))
      .map(after),
    ...rows.flatMap((r) => {
      const m = moving[r.id];
      return !m ? [r] : here(m.value) ? [after(m)] : [];
    }),
  ];
  const after = ({ row, value }: Moving): EntryJ => {
    const values = { ...row.values };
    if (value === null) delete values[field.key];
    else values[field.key] = value;
    return { ...row, values };
  };
  return { move: mayMove ? move : undefined, placed, moving: Object.values(moving) };
}

function InColumns({ view, model, onOpen }: ShapeProps) {
  const fields = live(model);
  const field = fields.find((f) => f.key === view.by)!;
  const { who, loaded } = useTeam();
  const counts = useSummary({ model: model.id, where: view.where, parts: [{ by: field.key }] });
  const { move, placed, moving } = useMove(field, model);
  if (counts.error) return <Problem error={counts.error} retry={() => void counts.refetch()} />;
  if (!counts.data || !loaded) return <Loading />;
  const count = new Map(counts.data.groups.map((g) => [g.keys[0] ?? '', g.count]));
  const heads: ColumnHead[] =
    field.kind === 'choice'
      ? field.options.map((o) => ({ key: o, label: o }))
      : field.kind === 'checkbox'
        ? [
            { key: 'false', label: t('no') },
            { key: 'true', label: t('yes') },
          ]
        : [...count.keys()].filter(Boolean).map((id) => ({
            key: id,
            label: who(id)?.name ?? t('someone_gone'),
            face: <Face who={who(id)} size={20} awake />,
          }));
  // Those to whom nothing says where they go come first: they wait for it.
  if (field.kind !== 'checkbox' && (count.has('') || !heads.length))
    heads.unshift({ key: '', label: t('not_filled') });
  return (
    <Columns
      name={view.name || model.name}
      columns={heads}
      onMove={move && ((id, to) => void move(id, inColumn(field, to)))}
    >
      {heads.map((head) => (
        <OneColumn
          key={head.key}
          {...{ view, field, head, placed, onOpen }}
          count={
            (count.get(head.key) ?? 0) +
            moving.reduce((n, m) => {
              const from = m.row.values[field.key] ?? null;
              const key = inColumn(field, head.key);
              return n + (m.value === key ? 1 : 0) - (from === key ? 1 : 0);
            }, 0)
          }
          fields={shownFields(view, fields).filter((f) => f !== field)}
        />
      ))}
    </Columns>
  );
}
function OneColumn({
  view,
  field,
  head,
  count,
  fields,
  placed,
  onOpen,
}: {
  view: View;
  field: Field;
  head: ColumnHead;
  count: number;
  fields: Field[];
  placed: ReturnType<typeof useMove>['placed'];
  onOpen(id: string): void;
}) {
  const draw = useDraw();
  const list = useRecords({
    ...asked(view),
    where: [...view.where, ...partOf(field, head.key || null)],
    limit: 25,
  });
  const read = list.data?.pages.flatMap((p) => p.records) ?? [];
  const here = inColumn(field, head.key);
  return (
    <Column
      head={head}
      count={count}
      rows={placed(read, (value) => value === here)}
      fields={fields}
      draw={draw}
      onOpen={onOpen}
      more={
        list.hasNextPage
          ? { busy: list.isFetchingNextPage, go: () => void list.fetchNextPage() }
          : undefined
      }
    />
  );
}

function InTime({ view, model, onOpen }: ShapeProps) {
  const fields = live(model);
  const start = fields.find((f) => f.key === view.start)!;
  const end = fields.find((f) => f.key === view.end);
  const calendar = view.shape === 'calendar';
  const [at, go] = useState(today);
  const draw = useDraw();
  const { move, placed } = useMove(start, model);
  const weeks = weeksOf(at);
  const [from, to] = calendar
    ? [weeks[0]![0]!, weeks.at(-1)!.at(-1)!]
    : [`${at.slice(0, 7)}-01`, addDays(addMonths(at, SPAN), -1)];
  // What began long ago may still last: only its end can put it aside, when it has one.
  const where: Condition[] = [
    ...view.where,
    { field: start.key, is: 'until', value: to },
    ...(calendar || !end ? [{ field: start.key, is: 'from' as const, value: from }] : []),
  ];
  const list = useRecords({
    model: model.id,
    where,
    order: { by: start.key, down: !calendar },
    limit: MANY,
  });
  if (list.error) return <Problem error={list.error} retry={() => void list.refetch()} />;
  const rows = list.data?.pages.flatMap((p) => p.records) ?? [];
  return (
    <div className="intime">
      <Months at={at} onGo={go} />
      {list.isPending ? (
        <Loading />
      ) : calendar ? (
        <Calendar
          month={at}
          field={start}
          rows={placed(rows, () => true)}
          fields={view.fields.length ? shownFields(view, fields) : []}
          draw={draw}
          onOpen={onOpen}
          onMove={
            move &&
            ((id, day) => {
              // The hour stays the same: only the day moved.
              const hour = String(rows.find((r) => r.id === id)?.values[start.key] ?? '').slice(10);
              void move(id, day + hour);
            })
          }
        />
      ) : (
        <Timeline
          name={view.name || model.name}
          month={at}
          start={start}
          end={end}
          rows={rows}
          onOpen={onOpen}
        />
      )}
      {list.hasNextPage && (
        <Button busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          {t('more_rows')}
        </Button>
      )}
    </div>
  );
}

/** How the values of a part are called. */
export function useLabels(view: View, fields: Field[], keys: (string | null)[]) {
  const { who } = useTeam();
  const links = view.parts.some((p) => fields.find((f) => f.key === p.by)?.kind === 'link');
  const titles = useTitles(links ? [...new Set(keys.filter((k) => k !== null))].slice(0, 60) : []);
  return (part: number, key: string | null): string => {
    if (key === null) return t('not_filled');
    const { by, step } = view.parts[part]!;
    switch (fields.find((f) => f.key === by)?.kind) {
      case 'date':
        return saySpan(key, step ?? 'day', part === 0);
      case 'checkbox':
        return t(key === 'true' ? 'yes' : 'no');
      case 'who':
        return who(key)?.name ?? t('someone_gone');
      case 'link':
        return titles.get(key) ?? '…';
      default:
        return key;
    }
  };
}

const measured = (view: View, model: ModelJ) => ({
  model: model.id,
  where: view.where,
  measure: view.measure,
});
function Apart({ n }: { n: number }) {
  return n > 0 ? <p className="tx">{t('other_currency', { n })}</p> : null;
}

function AsChart({ view, model, onPart, small }: ShapeProps) {
  const fields = live(model);
  const sum = useSummary({ ...measured(view, model), parts: view.parts });
  const groups = sum.data?.groups ?? [];
  const label = useLabels(
    view,
    fields,
    groups.flatMap((g) => g.keys),
  );
  if (sum.error) return <Problem error={sum.error} retry={() => void sum.refetch()} />;
  if (!sum.data) return <Loading />;
  const [first, second] = view.parts.map((p) => fields.find((f) => f.key === p.by));
  const step = first?.kind === 'date' ? (view.parts[0]!.step ?? 'day') : undefined;
  const { bars, series, undated } = arranged(groups, view.measure, {
    step,
    label,
    ...(second?.kind === 'choice' ? { sure: second.options } : {}),
  });
  return (
    <>
      <Chart
        name={view.name || model.name}
        bars={bars}
        series={series}
        measure={view.measure}
        field={fields.find((f) => f.key === view.measure.field)}
        along={!!step}
        line={view.draw === 'line'}
        undated={undated}
        height={small ? 210 : 320}
        onOpen={onPart}
      />
      <Apart n={sum.data.apart} />
      {sum.data.more && <p className="tx">{t('more_groups')}</p>}
    </>
  );
}

function AsNumber({ view, model, onPart }: ShapeProps) {
  const sum = useSummary(measured(view, model));
  if (sum.error) return <Problem error={sum.error} retry={() => void sum.refetch()} />;
  if (!sum.data) return <Loading />;
  const field = live(model).find((f) => f.key === view.measure.field);
  const { value, count } = sum.data.total;
  return (
    <>
      <Figure
        name={view.name || model.name}
        value={sayFigure(value, view.measure, field)}
        note={
          view.measure.of === 'count'
            ? model.name
            : t('measured_on', {
                what: t(`of_${view.measure.of}`, { field: field?.label ?? '' }),
                n: count,
              })
        }
        onOpen={() => onPart(undefined)}
      />
      <Apart n={sum.data.apart} />
    </>
  );
}
