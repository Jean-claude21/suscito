import type { Access } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import type { Engine } from '../../engine.ts';
import { appsOpenTo } from '../apps/index.ts';
import { openBoards } from '../views/index.ts';

export const KINDS = [
  'talk',
  'agent',
  'person',
  'team',
  'project',
  'board',
  'model',
  'app',
  'page',
] as const;
export interface Pin {
  kind: (typeof KINDS)[number];
  id: string;
}
export const MOST = 10;

/**
 * What someone pinned and may still open, in the order they did. The rest is kept without a word: it
 * comes back if it is opened to them again.
 */
export async function pinsOf(tx: Scoped, engine: Engine, who: string, access: Access) {
  const { rows } = await tx.query<Pin>(
    'select kind, target as id from pins where account_id = $1 order by pinned_at, target',
    [who],
  );
  const talks = await engine.work.cases(tx, {
    kind: 'talk',
    ids: rows.flatMap((p) => (p.kind === 'talk' ? p.id : [])),
  });
  const there = await openTo(tx, engine, access, rows);
  talks.forEach((t) => there.add(`talk:${t.id}`));
  return { pins: rows.filter((p) => there.has(`${p.kind}:${p.id}`)), talks };
}

/** Which of these are there for them, talks aside. */
async function openTo(tx: Scoped, engine: Engine, access: Access, asked: Pin[]) {
  const { base, work, views } = engine;
  const has = (kind: Pin['kind']) => asked.some((p) => p.kind === kind);
  const apps = has('app') || has('page') ? await appsOpenTo(tx, engine, access) : [];
  const lists: [Pin['kind'], { id: string }[]][] = [
    ['agent', has('agent') ? await work.agents(tx) : []],
    ['team', has('team') ? await work.teams(tx) : []],
    ['project', has('project') ? await work.projects(tx) : []],
    ['board', has('board') ? await openBoards(tx, views, access) : []],
    ['model', has('model') ? await base.models(tx, access) : []],
    ['app', apps],
    ['page', apps.flatMap((a) => a.pages)],
    ['person', has('person') ? await membersIn(tx) : []],
  ];
  return new Set(lists.flatMap(([kind, all]) => all.map((one) => `${kind}:${one.id}`)));
}
const membersIn = async (tx: Scoped) =>
  (
    await tx.query<{ id: string }>(
      'select account_id as id from members where company_id = kete_space()',
    )
  ).rows;

export async function setPin(
  tx: Scoped,
  engine: Engine,
  who: string,
  access: Access,
  pin: Pin,
  on: boolean,
) {
  if (!on) {
    await tx.query('delete from pins where account_id = $1 and kind = $2 and target = $3', [
      who,
      pin.kind,
      pin.id,
    ]);
    return;
  }
  // Two screens at once would each see room for one more.
  await tx.query('select pg_advisory_xact_lock(hashtextextended($1, 33))', [who]);
  await tx.query(
    `insert into pins (space_id, account_id, kind, target) values (kete_space(), $1, $2, $3)
     on conflict do nothing`,
    [who, pin.kind, pin.id],
  );
  const { pins } = await pinsOf(tx, engine, who, access);
  if (!pins.some((p) => p.kind === pin.kind && p.id === pin.id))
    throw new KeteError('not_found', 404);
  if (pins.length > MOST) throw new KeteError('too_many_pins', 409, { most: MOST });
}
