import { KeteError } from '@kete/core';
import { read } from '@kete/work';
import { allowed, type App, inCompany, json, may, type Services } from '../../platform/http.ts';
import type { Reader } from '../../platform/reader.ts';
import { appFrom, askApp } from '../apps/index.ts';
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

  co.post('/drafts', may('work'), async (c) => {
    if (!reader) throw new KeteError('draft_off', 409);
    const asked = read(Asked, await json(c));
    if (asked.what === 'app' && !allowed(c, 'manage')) throw new KeteError('not_allowed', 403);
    const question =
      asked.what === 'skill'
        ? askSkill(asked.said)
        : asked.what === 'app'
          ? askApp(asked.said)
          : await here(c, async (tx) => {
              const { id, definition } = await work.agent(tx, asked.agent);
              const teams = (await work.teams(tx)).filter((t) =>
                t.definition.members.some((m) => m.id === id),
              );
              return askWay({ ...definition, teams: teams.map((t) => t.definition) }, asked);
            });
    const over = turn(c.get('account').id);
    try {
      const raw = await reader.read(question);
      if (asked.what === 'app') return c.json(appFrom(raw, c.get('account').locale));
      return c.json(asked.what === 'skill' ? Skill.parse(raw) : Way.parse(raw));
    } catch (error) {
      log('a draft was not written', error);
      throw new KeteError('draft_failed', 502);
    } finally {
      over();
    }
  });
}
