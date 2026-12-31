// What a person decides, and what becomes of an action once accepted.
import type { Access, Values } from '@kete/base';
import { type Piece, settle } from '@kete/pieces';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import { standing } from './domain.ts';
import { redoOf } from './redo.ts';
import type { Requests } from './requests.ts';
import type { Corrections } from './corrections.ts';
import type { Learning } from './learning.ts';
import type { Trusting } from './trust.ts';
import type { Lessons } from './lessons.ts';
import type { Matters } from './matters.ts';
import type { Holders } from './holders.ts';
import {
  type Action,
  type RequestKind,
  type Ask,
  ACTION,
  ASK,
  json,
  checked,
  type Kit,
} from './model.ts';

export function createAnswers({
  base,
  kinds,
  signal,
  request,
  ask,
  lockCase,
  runById,
  facts,
  runs,
  restart,
  publish,
  agreed,
  skip,
  moved,
  definitionOf,
  decideLesson,
  decideChange,
  answered,
  learnFrom,
  decideTrust,
  weigh,
}: Kit & Requests & Matters & Holders & Lessons & Corrections & Learning & Trusting) {
  /**
   * A person answers. `accept` with `values`: as they corrected it. `refuse` with a `text`: the agent
   * takes it up again with that remark. `other`: something else is done instead. `text` or a `piece`,
   * or both, answer a question.
   */
  async function answer(
    tx: Scoped,
    id: string,
    by: Actor,
    access: Access,
    given: {
      do: 'accept' | 'refuse' | 'reply' | 'retry' | 'skip' | 'other';
      other?: string;
      text?: string;
      values?: Record<string, unknown>;
      piece?: unknown;
    },
  ): Promise<void> {
    if (by.kind !== 'person') throw new KeteError('person_needed', 403);
    const first = await request(tx, id);
    if (first.case) await lockCase(tx, first.case);
    const { rows } = await tx.query<Ask>(`select ${ASK} from requests where id = $1 for update`, [
      id,
    ]);
    const asked = rows[0]!;
    if (asked.body.only && by.id !== asked.person) throw new KeteError('not_yours', 403);
    if (asked.state === 'withdrawn') throw new KeteError('outdated', 409);
    if (asked.state === 'answered') throw new KeteError('already_decided', 409);
    const run = asked.run ? await runById(tx, asked.run) : null;
    if (
      run?.attribution &&
      !['change', 'trouble', 'lesson', 'skill', 'trust'].includes(asked.kind)
    ) {
      const where = standing(await facts(tx, run.case), await runs(tx, run.case)).get(run.id);
      // Something it rests on is being worked out again: wait for it rather than decide on sand.
      if (where === 'held') throw new KeteError('on_hold', 409);
      if (where === 'stale') throw new KeteError('outdated', 409);
    }
    const allowed: Record<RequestKind, string[]> = {
      action: ['accept', 'refuse', 'other'],
      change: ['accept', 'refuse'],
      result: ['accept', 'refuse'],
      question: ['reply'],
      trouble: ['accept', 'retry', 'skip'],
      lesson: ['accept', 'refuse'],
      skill: ['accept', 'refuse'],
      trust: ['accept', 'refuse'],
      // What it opens is for the application, in the same transaction.
      access: ['accept', 'refuse'],
    };
    if (!allowed[asked.kind].includes(given.do)) throw new KeteError('bad_answer', 400);
    const text = given.text?.trim().slice(0, 4000) ?? '';
    let settled: ReturnType<typeof settle> | undefined;
    const again = async (question: string, answer = text) => {
      // What it was changing, it still is, once it has the answer it needed.
      const redo = run?.note?.redo;
      if (run) await restart(tx, run, asked.id, { question, answer, ...(redo ? { redo } : {}) });
    };
    /** It is called again to change what it had made, knowing what that was. */
    const redone = async (question: string) => {
      const note = { question, answer: text, redo: redoOf(asked, text) };
      if (run) await restart(tx, run, asked.id, note);
    };

    switch (asked.kind) {
      case 'action': {
        const action = (
          await tx.query<Action>(`select ${ACTION} from actions where id = $1`, [asked.action])
        ).rows[0]!;
        if (given.do !== 'refuse') {
          const kind = kinds.get(action.name)!;
          const way = given.do === 'other' ? given.other : null;
          if (way !== null && !kind.others?.some((o) => o.name === way))
            throw new KeteError('bad_answer', 400);
          if (asked.body.just && asked.body.just !== way) throw new KeteError('not_allowed', 403);
          if (given.values && kind.inner) throw new KeteError('bad_answer', 400);
          // Files are taken off by hand, never added: nobody checked that this person may give them.
          for (const f of kind.fields) {
            const held = [action.input[f.key] ?? []].flat() as unknown[];
            const kept = [given.values?.[f.key] ?? []].flat() as unknown[];
            if (f.kind === 'file' && kept.some((id) => !held.includes(id)))
              throw new KeteError('bad_answer', 400);
          }
          const input = given.values
            ? checked(kind.fields, { ...action.input, ...given.values })
            : action.input;
          await tx.query(`update actions set state = 'ready', input = $2, way = $3 where id = $1`, [
            action.id,
            json(input),
            way,
          ]);
          await signal(tx, { kind: 'action.ready', action: action.id });
        } else {
          await tx.query(
            `update actions set state = 'refused', ended_at = now(), problem = $2 where id = $1`,
            [action.id, text || null],
          );
          if (text) await redone(`Refused: ${action.name}`);
        }
        break;
      }
      case 'change':
        await base.decide(tx, access, asked.change!, { by, accept: given.do === 'accept' });
        if (given.do === 'refuse' && text) await redone('Your change was refused');
        break;
      case 'access':
        break;
      case 'lesson':
        await decideLesson(tx, String(asked.body.lesson), by, given.do === 'accept', given.values);
        break;
      case 'skill':
        await decideChange(tx, String(asked.body.change), by, given.do === 'accept', given.values);
        break;
      case 'trust':
        await decideTrust(tx, asked, by, given.do === 'accept');
        break;
      case 'question':
        if (given.piece !== undefined && asked.body.piece) {
          settled = settle(asked.body.piece as Piece, given.piece);
          const { value, changed } = settled;
          await again(
            String(asked.body.title ?? ''),
            [text, JSON.stringify({ their_version: value, what_they_changed: changed })]
              .filter(Boolean)
              .join('\n'),
          );
          break;
        }
        if (!text) throw new KeteError('bad_answer', 400);
        await again(String(asked.body.title ?? ''));
        break;
      case 'result':
      case 'trouble': {
        if (asked.action) {
          await close();
          // `accept`: it did happen. `retry`: it did not, do it. `skip`: leave it.
          if (given.do === 'accept') return ended(tx, asked.action, { state: 'done' });
          if (given.do === 'retry') {
            await tx.query(
              `update actions set state = 'ready', problem = null, ended_at = null
               where id = $1 and state in ('failed', 'unsure')`,
              [asked.action],
            );
            await signal(tx, { kind: 'action.ready', action: asked.action });
          }
          break;
        }
        if (given.do === 'accept') {
          if (!run?.attribution) throw new KeteError('bad_answer', 400);
          const { result } = await definitionOf(tx, run.attribution, run.attributionVersion!);
          if (asked.body.step) {
            const step = asked.body.fields as Parameters<typeof checked>[0];
            const corrected = checked(step, {
              ...(asked.body.values as Values),
              ...given.values,
            });
            // What they emptied stays empty.
            const all = Object.fromEntries(step.map((f) => [f.key, corrected[f.key] ?? null]));
            await close();
            return agreed(tx, run, all as unknown as Values);
          }
          const values = checked(result.fields, {
            ...((asked.body.values as Values | undefined) ?? {}),
            ...given.values,
          });
          await tx.query(`update runs set state = 'done', ended_at = now() where id = $1`, [
            run.id,
          ]);
          await close();
          await publish(tx, { case: run.case, name: result.fact, values, by, run: run.id });
          return;
        }
        if (given.do === 'refuse' && asked.body.step) {
          await tx.query(`update runs set state = 'skipped', ended_at = now() where id = $1`, [
            run!.id,
          ]);
        } else if (given.do === 'refuse') {
          // Someone who holds an attribution does it; only an agent's work can be sent back.
          if (!run?.agent || !text) throw new KeteError('bad_answer', 400);
          await redone('Your result was sent back');
        } else if (given.do === 'retry') await again(text ? 'Try again' : '');
        else if (run) await skip(tx, run);
        break;
      }
    }
    await close();
    if (asked.case) await moved(tx, asked.case);

    async function close() {
      await tx.query(
        `update requests set state = 'answered', answer = $2, answered_by = $3, answered_at = now()
         where id = $1`,
        [
          id,
          json({
            do: given.do,
            ...(text ? { text } : {}),
            ...(given.other ? { other: given.other } : {}),
            ...(given.values ? { values: given.values } : {}),
            ...(settled ? { piece: settled.value } : {}),
          }),
          json(by),
        ],
      );
      await learnFrom(tx, await answered(tx, asked, by, { ...given, text }));
      if (asked.run && ['action', 'result', 'change'].includes(asked.kind))
        await weigh(tx, [asked.run]);
    }
  }
  /** Takes an accepted action to perform it. Null when it is no longer to be done. */
  async function begin(tx: Scoped, id: string): Promise<Action | null> {
    const { rows } = await tx.query<Action>(
      `update actions set state = 'doing' where id = $1 and state = 'ready' returning ${ACTION}`,
      [id],
    );
    return rows[0] ?? null;
  }
  /** `unsure`: nobody knows whether it happened, so nobody does it again without a person. */
  async function ended(
    tx: Scoped,
    id: string,
    end: { state: 'done' | 'failed' | 'unsure'; result?: Values; problem?: string },
  ): Promise<void> {
    const found = await tx.query<Action>(`select ${ACTION} from actions where id = $1`, [id]);
    const action = found.rows[0];
    if (!action) throw new KeteError('action_unknown', 404);
    await lockCase(tx, action.case);
    const done = await tx.query(
      `update actions set state = $2, result = $3, problem = $4, ended_at = now()
       where id = $1 and state in ('doing', 'unsure', 'failed')`,
      [id, end.state, end.result ? json(end.result) : null, end.problem?.slice(0, 1000) ?? null],
    );
    if (!done.rowCount) return;
    const run = await runById(tx, action.run);
    const kind = kinds.get(action.name);
    if (end.state === 'done') {
      await publish(tx, {
        case: action.case,
        name: `${action.name}_${action.way ?? 'done'}`,
        values: { ...action.input, ...end.result },
        by: { kind: 'system', id: action.name },
        outside: kind?.answers ?? false,
        once: `action:${id}`,
      });
      if (kind?.answers && !run.attribution)
        await restart(tx, run, id, {
          question: 'what you asked to do outside',
          answer: `Accepted. What came back is in the case, as the fact \`${action.name}_done\`: say it simply, and go on.`,
        });
    } else {
      // Whoever decided of it, when it is done in their name.
      const { rows } = await tx.query<{ person: string }>(
        `select person from requests where action_id = $1 and (body ->> 'only')::boolean limit 1`,
        [id],
      );
      await ask(tx, {
        case: action.case,
        action: id,
        kind: 'trouble',
        person: rows[0]?.person ?? run.owner!,
        only: Boolean(rows[0]),
        body: {
          action: action.name,
          title: kind?.title ?? action.name,
          problem: end.state === 'unsure' ? 'action_unsure' : 'action_failed',
          detail: end.problem ?? '',
          values: action.input,
        },
      });
    }
    await moved(tx, action.case);
  }

  return { answer, begin, ended };
}
export type Answers = ReturnType<typeof createAnswers>;
