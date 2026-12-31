// An application that leans on tables of another one works without them: here is what it is then.
import { type Field, gatherOf } from '@kete/base';
import type { Attribution } from '@kete/work';
import { modelBefore } from '@kete/work/path';
import type { AppFile } from './shape.ts';

type Model = AppFile['models'][number];
type Lines = Extract<Field, { kind: 'lines' }>;
type Leaning = Omit<Field, 'show'> &
  Partial<Record<'start' | 'show' | 'calc' | 'instead', unknown>>;

/** The fields left once those that lead to `gone` are, and what leaned on them no longer does. */
function fieldsLeft(fields: Field[], gone: Set<string>): Field[] {
  let left = fields.flatMap((f): Field[] => {
    if (f.kind === 'link') return gone.has(f.model) ? [] : [f];
    if (gatherOf(f)?.some((t) => gone.has(t.model))) return [];
    if (f.kind !== 'lines') return [f];
    const columns = columnsLeft(f.columns, gone);
    return columns.length ? [{ ...f, columns }] : [];
  });
  // One that goes may take another with it.
  for (let size = -1; size !== left.length;) {
    size = left.length;
    const keys = new Set(left.map((f) => f.key));
    left = left.flatMap((f) => {
      const next = { ...f } as Leaning;
      if (f.show?.some((c) => !keys.has(c.field))) delete next.show;
      if ('start' in f && f.start && 'by' in f.start && !keys.has(f.start.by)) delete next.start;
      if ('instead' in f && f.instead && !keys.has(f.instead)) delete next.instead;
      const calc = 'calc' in f ? f.calc : undefined;
      if (calc && 'sum' in calc && !keys.has(calc.sum)) return [];
      if (calc && 'group' in calc && !keys.has(calc.group)) return [];
      if (calc && 'do' in calc) {
        const of = calc.of.filter((p) => typeof p === 'number' || keys.has(p));
        if (!of.some((p) => typeof p === 'string')) return [];
        next.calc = { ...calc, of };
      }
      return [next as Field];
    });
  }
  return left;
}
function columnsLeft(columns: Lines['columns'], gone: Set<string>): Lines['columns'] {
  const left = columns.filter((c) => c.kind !== 'link' || !gone.has(c.model));
  const keys = new Set(left.map((c) => c.key));
  return left.map((c) => (c.start && !keys.has(c.start.by) ? { ...c, start: undefined } : c));
}

/**
 * The same application without these tables: neither the fields that lead there, nor the steps that
 * start there, write there, or read there; nor those that waited for them.
 */
export function without(file: AppFile, gone: Set<string>): AppFile {
  if (!gone.size) return file;
  const lost = new Map<string, Set<string>>();
  const models = file.models
    .filter((m) => !gone.has(m.id))
    .map((m): Model => {
      const fields = fieldsLeft(m.fields, gone) as Model['fields'];
      const keys = new Set(fields.map((f) => f.key));
      lost.set(m.id, new Set(m.fields.flatMap((f) => (keys.has(f.key) ? [] : f.key))));
      const { rules, freeze, ...rest } = m;
      const held = rules?.filter((r) =>
        [...r.when, ...r.hold].every((c) => keys.has(c.field) && (!c.than || keys.has(c.than))),
      );
      return {
        ...rest,
        fields,
        ...(held?.length && { rules: held }),
        ...(freeze && { freeze: { ...freeze, open: freeze.open.filter((k) => keys.has(k)) } }),
      };
    });
  const isLost = (model: string | undefined, key: string | undefined) =>
    !!model && !!key && !!lost.get(model)?.has(key);

  const attributions = stepsLeft(file, gone, isLost);
  const views = file.views.filter(
    ({ view: v }) =>
      !gone.has(v.model) &&
      ![...v.where.map((c) => c.field), v.by, v.start, v.end, v.cover, v.measure.field].some((k) =>
        isLost(v.model, k),
      ),
  );
  const shown = new Set(views.map((v) => v.id));
  return {
    ...file,
    models,
    attributions,
    agents: file.agents.map((a) => {
      const { models: seen, ...access } = a.definition.access;
      const kept = Object.entries(seen ?? {}).filter(([id]) => !gone.has(id));
      return {
        ...a,
        definition: {
          ...a.definition,
          access: { ...access, ...(kept.length && { models: Object.fromEntries(kept) }) },
        },
      };
    }),
    views: views.map(({ id, view: { order, ...v } }) => ({
      id,
      view: {
        ...v,
        fields: v.fields.filter((k) => !isLost(v.model, k)),
        parts: v.parts.filter((p) => !isLost(v.model, p.by)),
        ...(order && !isLost(v.model, order.by) && { order }),
      },
    })),
    boards: file.boards.map((b) => ({ ...b, tiles: b.tiles.filter((t) => shown.has(t.view)) })),
    pages: file.pages.map((p) => ({
      ...p,
      views: p.views.filter((v) => shown.has(v)),
      ...(p.quick && {
        quick: p.quick.filter((q) => !q.where.some((c) => isLost(p.model, c.field))),
      }),
    })),
    papers: file.papers.map(({ model, paper }) => ({
      model,
      paper: {
        ...paper,
        to: isLost(model, paper.to ?? undefined) ? null : paper.to,
        fields: paper.fields.filter((k) => !isLost(model, k)),
        earlier: isLost(model, paper.earlier?.by) ? null : paper.earlier,
      },
    })),
  };
}

function stepsLeft(
  file: AppFile,
  gone: Set<string>,
  isLost: (model: string | undefined, key: string | undefined) => boolean,
): AppFile['attributions'] {
  type Held = AppFile['attributions'][number];
  const one = (a: Held): Held[] => {
    const { wake, does, result } = a.definition;
    const { start } = wake;
    if (start?.on === 'record') {
      if (gone.has(start.model) || isLost(start.model, start.field)) return [];
      if (start.where.some((c) => isLost(start.model, c.field))) return [];
    }
    const from = modelBefore(a.definition, file.attributions);
    const fields = result.fields.filter((f) => f.kind !== 'link' || !gone.has(f.model));
    if (!does) return fields.length ? [{ ...a, definition: settled(a, { fields }) }] : [];
    const to =
      does.kind === 'make'
        ? does.model
        : does.by === undefined
          ? from
          : linked(file, from, does.by);
    if (!to || gone.has(to) || (does.kind === 'change' && isLost(from, does.by))) return [];
    const values = Object.fromEntries(
      Object.entries(does.values).filter(
        ([key, v]) =>
          !isLost(to, key) &&
          !('read' in v && isLost(from, v.by ?? v.read)) &&
          !('self' in v && !!from && gone.has(from)),
      ),
    );
    return [{ ...a, definition: { ...settled(a, { fields }), does: { ...does, values } } }];
  };
  let left = file.attributions.flatMap(one);
  // What waited for one that went waits for nothing.
  for (let size = -1; size !== left.length;) {
    size = left.length;
    const given = new Set(left.map((a) => a.definition.result.fact));
    const was = new Set(file.attributions.map((a) => a.definition.result.fact));
    left = left.flatMap((a) => {
      const { wake } = a.definition;
      const facts = wake.facts.filter((f) => given.has(f) || !was.has(f));
      if (facts.length === wake.facts.length) return [a];
      if (!facts.length && !wake.start) return [];
      const when = wake.when.filter((c) => facts.includes(c.fact));
      return [{ ...a, definition: { ...a.definition, wake: { ...wake, facts, when } } }];
    });
  }
  return left;
}
const settled = (
  { definition: d }: { definition: Attribution },
  { fields }: { fields: Attribution['result']['fields'] },
): Attribution => ({ ...d, result: { ...d.result, fields } });
const linked = (file: AppFile, model: string | undefined, by: string) => {
  const link = file.models.find((m) => m.id === model)?.fields.find((f) => f.key === by);
  return link?.kind === 'link' ? link.model : undefined;
};
