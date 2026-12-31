// How the documents of a company look, and what those of each table hold.
import type { Field, Model } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';

const Key = z.string().max(40);
/** The same head on every document. */
export const Letterhead = z.object({
  /** Empty: the name of the company. */
  name: z.string().trim().max(120).default(''),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .default('#0c5f73'),
  foot: z.string().max(600).default(''),
  lang: z.enum(['fr', 'en']).default('fr'),
  logo: z.uuid().nullable().default(null),
});
export type Letterhead = z.output<typeof Letterhead>;

/** What the documents of a table hold, in this order. */
export const PaperOf = z.object({
  title: z.string().trim().min(1).max(60),
  /** The link that says for whom it is. */
  to: Key.nullable().default(null),
  fields: z.array(Key).max(80),
  /**
   * Recalls those of the same table numbered before this one that share a link with it: what was asked
   * for already on the same order.
   */
  earlier: z
    .object({
      label: z.string().trim().min(1).max(60),
      by: Key,
      fields: z.array(Key).min(1).max(6),
    })
    .nullable()
    .default(null),
  /** Said after everything else: conditions, thanks. */
  end: z.string().max(4000).default(''),
  /** Above the place to sign; empty, there is none. */
  sign: z.string().max(200).default(''),
});
export type PaperOf = z.output<typeof PaperOf>;

export async function letterhead(tx: Scoped, lang: 'fr' | 'en' = 'fr'): Promise<Letterhead> {
  const { rows } = await tx.query<{ head: unknown }>(
    'select head from letterheads where space_id = kete_space()',
  );
  return rows[0] ? Letterhead.parse(rows[0].head) : Letterhead.parse({ lang });
}
export async function keepLetterhead(tx: Scoped, head: Letterhead) {
  await tx.query(
    `insert into letterheads (space_id, head) values (kete_space(), $1)
     on conflict (space_id) do update set head = excluded.head`,
    [JSON.stringify(head)],
  );
}

/** By table. */
export async function papers(tx: Scoped): Promise<Record<string, PaperOf>> {
  const { rows } = await tx.query<{ model: string; paper: unknown }>(
    'select model_id as model, paper from papers where space_id = kete_space()',
  );
  return Object.fromEntries(rows.map((r) => [r.model, PaperOf.parse(r.paper)]));
}
export async function keepPaper(
  tx: Scoped,
  model: Pick<Model, 'id' | 'fields'>,
  paper: PaperOf | null,
) {
  if (!paper) {
    await tx.query('delete from papers where space_id = kete_space() and model_id = $1', [
      model.id,
    ]);
    return;
  }
  const live = model.fields.filter((f) => !f.archived);
  const wrong = paper.fields.find((key) => !live.some((f) => f.key === key));
  if (wrong) throw new KeteError('unknown_field', 400, { key: wrong });
  if (paper.to && !live.some((f) => f.key === paper.to && f.kind === 'link'))
    throw new KeteError('unknown_field', 400, { key: paper.to });
  const { earlier } = paper;
  if (earlier) {
    const lost = earlier.fields.find(
      (key) => !live.some((f) => f.key === key && f.kind !== 'lines'),
    );
    if (lost) throw new KeteError('unknown_field', 400, { key: lost });
    if (!live.some((f) => f.key === earlier.by && f.kind === 'link' && !f.multiple))
      throw new KeteError('unknown_field', 400, { key: earlier.by });
    if (!live.some((f) => f.kind === 'serial'))
      throw new KeteError('unknown_field', 400, { key: 'serial' });
  }
  await tx.query(
    `insert into papers (space_id, model_id, paper) values (kete_space(), $1, $2)
     on conflict (space_id, model_id) do update set paper = excluded.paper`,
    [model.id, JSON.stringify(paper)],
  );
}

/** What a document may hold. Its name and its number are at its head already. */
export const printable = (f: Field) => !['file', 'serial'].includes(f.kind) && f.key !== 'title';
/** To begin with: what one says to someone outside, and not how the work goes on here. */
export function firstPaper(model: Model): PaperOf {
  const live = model.fields.filter((f) => !f.archived);
  const to = live.find((f) => f.kind === 'link' && !f.multiple)?.key ?? null;
  return PaperOf.parse({
    title: model.name.slice(0, 60),
    to,
    fields: live
      .filter(
        (f) =>
          printable(f) &&
          f.key !== to &&
          !['who', 'checkbox'].includes(f.kind) &&
          !(f.kind === 'choice' && f.step),
      )
      .map((f) => f.key),
  });
}
