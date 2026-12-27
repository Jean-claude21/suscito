// The blocks a company keeps for itself.
import { KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import type { Access } from './access.ts';
import { type Block, type BlockField, detached } from './blocks.ts';
import { Field, type StoredField, TITLE } from './fields.ts';
import { parse } from './model.ts';
import { checkRules, Rules } from './rules.ts';
import { checkShape } from './shape.ts';

const Kept = z.object({
  name: z.string().trim().min(1).max(60),
  about: z.string().trim().max(200).default(''),
  fields: z
    .array(Field)
    .min(1)
    .max(40)
    .refine((list) => new Set(list.map((f) => f.key)).size === list.length, 'duplicate_key')
    .refine((list) => list.every((f) => f.key !== TITLE), 'title_kept'),
  rules: Rules.default([]),
});
export type BlockInput = z.input<typeof Kept>;
/** More than that, nobody finds theirs. */
const MOST = 60;

const mayShape = (access: Access) => {
  if (access.level !== 'manage') throw new KeteError('not_allowed', 403);
};

export function createBlocks() {
  async function blocks(tx: Scoped): Promise<Block[]> {
    const { rows } = await tx.query<Block>(
      'select id, name, about, fields, rules from blocks order by kete_fold(name)',
    );
    return rows;
  }
  /** Kept to stand by itself: what it said of the rest of its model is left out. */
  async function keepBlock(tx: Scoped, access: Access, input: BlockInput): Promise<Block> {
    mayShape(access);
    const { name, about, ...given } = parse(Kept, input);
    const fields = parse(z.array(Field), detached(given.fields as BlockField[]));
    const here = new Set(fields.map((f) => f.key));
    const rules = given.rules.filter((r) =>
      [...r.when, ...r.hold].every((c) => here.has(c.field) && (!c.than || here.has(c.than))),
    );
    checkShape(fields as StoredField[]);
    checkRules(fields, rules);
    const { rows: held } = await tx.query<{ n: number }>('select count(*)::int as n from blocks');
    if (held[0]!.n >= MOST) throw new KeteError('too_many', 409);
    const { rows } = await tx
      .query<Block>(
        `insert into blocks (space_id, name, about, fields, rules)
         values (kete_space(), $1, $2, $3, $4) returning id, name, about, fields, rules`,
        [name, about, JSON.stringify(fields), JSON.stringify(rules)],
      )
      .catch((error: unknown) => {
        if ((error as { constraint?: string }).constraint === 'blocks_name')
          throw new KeteError('name_taken', 409);
        throw error;
      });
    return rows[0]!;
  }
  async function dropBlock(tx: Scoped, access: Access, id: string): Promise<void> {
    mayShape(access);
    const { rowCount } = await tx.query('delete from blocks where id = $1', [parse(z.uuid(), id)]);
    if (!rowCount) throw new KeteError('block_unknown', 404);
  }
  return { blocks, keepBlock, dropBlock };
}
