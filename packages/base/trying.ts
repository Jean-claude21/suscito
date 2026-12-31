// What a change is made of, what it would do, and reading as if it had been made.
import { randomUUID } from 'node:crypto';
import { type Actor, ActorSchema, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import type { Access } from './access.ts';
import { parse } from './model.ts';
import { type Effect, Op, type OpInput, type RecordState } from './ops.ts';
import { saveEntry } from './saving.ts';

export const WriteInput = z.object({
  actor: ActorSchema,
  /** The door it came through, such as `app`, `mcp` or `import`. */
  via: z.string().min(1).max(40),
  reason: z.string().max(400).default(''),
  once: z.string().min(1).max(200).optional(),
  /** Wait for a person even when the access would allow writing now. */
  propose: z.boolean().default(false),
  /** Whom it is written for: what is made is theirs. Without it, whoever writes. */
  owner: z.string().min(1).max(80).optional(),
  ops: z.array(Op).min(1).max(200),
});

const FRESH = { starts: undefined };
/** Ids are chosen before anything is written: what is shown is what will be. */
export const withIds = ({ ops, owner, actor }: z.output<typeof WriteInput>): Op[] =>
  ops.map((op) => {
    if (op.kind === 'model.create') return { ...op, id: op.id ?? randomUUID() };
    if (op.kind === 'record.create')
      return { ...op, id: op.id ?? randomUUID(), ...FRESH, made: owner ?? actor.id };
    return op.kind === 'record.update' ? { ...op, ...FRESH } : op;
  });
export const waitsFor = (access: Access, input: { propose: boolean }, ask: boolean) =>
  ask || input.propose || access.level === 'propose';

export interface Preview {
  ops: Op[];
  effects: Effect[];
  asks: boolean;
}

export interface WriteRequest {
  actor: Actor;
  via: string;
  reason?: string;
  once?: string;
  propose?: boolean;
  owner?: string | undefined;
  ops: OpInput[];
}

type Run = (
  tx: Scoped,
  access: Access,
  actor: Actor,
  ops: Op[],
) => Promise<{ effects: Effect[]; ask: boolean; ops: Op[] }>;

export function createTrying(run: Run) {
  /** What a change would do, and whether a person would decide of it. Nothing is written. */
  async function preview(tx: Scoped, access: Access, request: WriteRequest): Promise<Preview> {
    const input = parse(WriteInput, request);
    const { effects, ask, ops } = await asIf(tx, [], () =>
      run(tx, access, input.actor, withIds(input)),
    );
    return { ops, effects, asks: waitsFor(access, input, ask) };
  }
  /**
   * Does something as if these changes had been made. Nothing it writes stays, and nobody else sees
   * it: for reading only. What can no longer be made is left aside. `were`: records first put as they
   * were once, whatever holds them today.
   */
  async function asIf<T>(
    tx: Scoped,
    past: { actor: Actor; ops: Op[] }[],
    job: () => Promise<T>,
    were: { record: string; state: RecordState | null }[] = [],
  ): Promise<T> {
    await tx.query('savepoint as_if');
    try {
      for (const { record, state } of were) await saveEntry(tx, record, state);
      for (const { actor, ops } of past) {
        await tx.query('savepoint one');
        try {
          await run(tx, { level: 'manage' }, actor, ops);
        } catch (error) {
          if (!(error instanceof KeteError)) throw error;
          await tx.query('rollback to savepoint one');
        }
        await tx.query('release savepoint one');
      }
      return await job();
    } finally {
      // Released too: one inside another would else come back to the wrong place.
      await tx.query('rollback to savepoint as_if');
      await tx.query('release savepoint as_if');
    }
  }
  return { preview, asIf };
}
