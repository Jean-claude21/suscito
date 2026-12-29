// A person asked an agent to change what it had made: what its next version keeps of the last.
import type { Effect, Values } from '@kete/base';
import type { Scoped } from '@kete/core';
import { type Ask, ASK, json, type RequestKind } from './model.ts';

/** What an agent called again is told of the version sent back. */
export interface Redo {
  /** The request it comes from. */
  request: string;
  wish: string;
  made: unknown;
}
/** What a new version says of the one before. */
export interface Before {
  id: string;
  version: number;
  wish: string;
  values?: Values;
  effects?: Effect[];
}
type Body = {
  action?: string;
  title?: string;
  values?: Values;
  effects?: Effect[];
  before?: Before;
};

/** What a change would write, as its tools take it: a record not made yet has no id. */
const written = (e: Effect) =>
  e.on === 'record'
    ? { model: e.model, ...(e.before ? { record: e.id } : {}), values: e.after?.values ?? null }
    : { ...(e.before ? { model: e.id } : {}), ...e.after };
/** What was shown to the person, for whoever made it to start from. */
export function redoOf(asked: Ask, wish: string): Redo {
  const { values, effects } = asked.body as Body;
  return { request: asked.id, wish, made: values ?? effects?.map(written) };
}

const about = (body: Body) => {
  const first = body.effects?.[0];
  return first && `${first.on}|${first.on === 'record' ? first.model : ''}`;
};
/** The same thing asked for again, and not another that the agent asks for on its way. */
const sameThing = (kind: RequestKind, old: Body, now: Body) =>
  kind === 'action'
    ? old.action === now.action && old.title === now.title
    : kind === 'change'
      ? about(old) === about(now)
      : true;

/** The version a request takes the place of, held until the end of the transaction. */
export async function versionBefore(
  tx: Scoped,
  input: { run?: string; kind: RequestKind; body: Record<string, unknown> },
): Promise<Before | null> {
  if (!input.run || !['action', 'change', 'result'].includes(input.kind)) return null;
  const { rows } = await tx.query<{ redo: Redo | null }>(
    `select note -> 'redo' as redo from runs where id = $1`,
    [input.run],
  );
  const redo = rows[0]?.redo;
  if (!redo) return null;
  const old = (
    await tx.query<Ask>(`select ${ASK} from requests where id = $1 for update`, [redo.request])
  ).rows[0];
  if (!old || old.kind !== input.kind) return null;
  // One version follows another: what comes after it is something else.
  if ((old.answer as { next?: string } | null)?.next) return null;
  const body = old.body as Body;
  if (!sameThing(old.kind, body, input.body as Body)) return null;
  return {
    id: old.id,
    version: (body.before?.version ?? 0) + 1,
    wish: redo.wish,
    ...(body.values ? { values: body.values } : {}),
    ...(body.effects ? { effects: body.effects } : {}),
  };
}
/** The version sent back leads to the one that takes its place. */
export const follow = (tx: Scoped, before: Before, next: string) =>
  tx.query(`update requests set answer = coalesce(answer, '{}') || $2::jsonb where id = $1`, [
    before.id,
    json({ next }),
  ]);
