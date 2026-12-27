// The only writes on models and records themselves.
import { KeteError, type Scoped } from '@kete/core';
import { TITLE } from './fields.ts';
import type { ModelState, RecordState } from './ops.ts';

export async function saveModel(tx: Scoped, id: string, state: ModelState | null) {
  await (state
    ? tx.query(
        `update models set name = $2, description = $3, fields = $4, rules = $5, settled = $6,
           version = version + 1,
           updated_at = now(), deleted_at = null where id = $1`,
        [
          id,
          state.name,
          state.description,
          JSON.stringify(state.fields),
          JSON.stringify(state.rules ?? []),
          state.freeze ? JSON.stringify(state.freeze) : null,
        ],
      )
    : tx.query(
        'update models set deleted_at = now(), version = version + 1, updated_at = now() where id = $1',
        [id],
      ));
}

export async function saveEntry(tx: Scoped, id: string, state: RecordState | null) {
  await (state
    ? tx.query(
        `update records set title = $2, values = $3, sources = $4, version = version + 1,
           updated_at = now(), deleted_at = null where id = $1`,
        [id, state.values[TITLE], JSON.stringify(state.values), JSON.stringify(state.sources)],
      )
    : tx.query(
        'update records set deleted_at = now(), version = version + 1, updated_at = now() where id = $1',
        [id],
      ));
}

/** What the database refuses, said with a code. */
export function named(error: unknown): never {
  const { constraint } = error as { constraint?: string };
  if (constraint === 'models_name') throw new KeteError('name_taken', 409);
  if (constraint === 'models_pkey' || constraint === 'records_pkey')
    throw new KeteError('id_taken', 409);
  throw error;
}
