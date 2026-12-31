import { ownOnly } from '@kete/base';
import { KeteError } from '@kete/core';
import { type Question, read } from '@kete/work';
import {
  access,
  allowed,
  type App,
  type Asked as AskedBy,
  inCompany,
  json,
  may,
  type Services,
} from '../../platform/http.ts';
import type { Reader } from '../../platform/reader.ts';
import { appFrom, askApp } from '../apps/index.ts';
import { askGoal, dayOf, goalFrom } from '../goals/index.ts';
import { Asked, askSkill, askWay, Skill, Way } from './ask.ts';

/** By person and hour: enough to look for one's words, not to have a book written. */
const MOST = 20;
const HOUR = 60 * 60_000;

/** A sentence becomes a text to read again. Nothing is kept here. */
export function draftRoutes(
  co: App,
  { db, engine, log, reader }: Services & { reader?: Reader | undefined },
) {
  const { work } = engine;
  const here = inCompany(db);
  const turns = new Map<string, { n: number; until: number; busy: boolean }>();
  const turn = (person: string) => {
    const now = Date.now();
    for (const [k, t] of turns) if (t.until < now && !t.busy) turns.delete(k);
    const mine = turns.get(person) ?? { n: 0, until: now + HOUR, busy: false };
    if (mine.busy || mine.n >= MOST) throw new KeteError('too_many_drafts', 429);
    turns.set(person, mine);
    mine.busy = true;
    mine.n++;
    return () => void (mine.busy = false);
  };

  /** What to ask, and what is made of the answer. */
  async function asks(
    c: AskedBy,
    asked: Asked,
  ): Promise<{ question: Question; made: (raw: unknown) => object }> {
    switch (asked.what) {
      case 'skill':
        return { question: askSkill(asked.said), made: (raw) => Skill.parse(raw) };
      case 'app':
        return {
          question: askApp(asked.said),
          made: (raw) => appFrom(raw, c.get('account').locale),
        };
      case 'goal': {
        // Only the tables they see: a proposal never tells of another one.
        const [models, today] = await here(c, async (tx) => [
          (await engine.base.models(tx, access(c))).filter((m) => !ownOnly(access(c), m.id)),
          await dayOf(tx, work, c.get('account').id),
        ]);
        return {
          question: askGoal(asked.said, models, today),
          made: (raw) => goalFrom(raw, models),
        };
      }
      case 'way': {
        const of = await here(c, async (tx) => {
          const { id, definition } = await work.agent(tx, asked.agent);
          const teams = (await work.teams(tx)).filter((t) =>
            t.definition.members.some((m) => m.id === id),
          );
          return { ...definition, teams: teams.map((t) => t.definition) };
        });
        return { question: askWay(of, asked), made: (raw) => Way.parse(raw) };
      }
    }
  }

  co.post('/drafts', may('work'), async (c) => {
    if (!reader) throw new KeteError('draft_off', 409);
    const asked = read(Asked, await json(c));
    if (asked.what === 'app' && !allowed(c, 'manage')) throw new KeteError('not_allowed', 403);
    const { question, made } = await asks(c, asked);
    const over = turn(c.get('account').id);
    try {
      return c.json(made(await reader.read(question)));
    } catch (error) {
      log('a draft was not written', error);
      throw new KeteError('draft_failed', 502);
    } finally {
      over();
    }
  });
}
