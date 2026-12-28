import { type Actor, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { Someone } from './domain.ts';
import { read } from './read.ts';

/** Someone in a talk. `seen`: the position of the last message they read. */
export interface TalkMember {
  kind: 'agent' | 'person';
  id: string;
  follows: Follows;
  seen: number;
}
/** What an agent is told of: every message, or those that name it. */
export type Follows = 'all' | 'named';
export type Who = z.output<typeof Someone>;
/** Someone present, by the name others call them. */
export interface Named {
  kind: 'agent' | 'person';
  id: string;
  name: string;
}

const Members = z.array(Someone).min(1).max(60);
const once = (all: Who[]) => all.filter((m, i) => all.findIndex((o) => o.id === m.id) === i);
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Who a text names with `@Name`. The longest name wins: `@Nora Blue` does not call Nora. */
export function namedIn(text: string, present: Named[]): Named[] {
  let left = fold(text);
  const found: Named[] = [];
  for (const who of [...present].sort((a, b) => b.name.length - a.name.length)) {
    const name = fold(who.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const without = left.replace(
      new RegExp(`(?<![\\p{L}\\p{N}])@${name}(?![\\p{L}\\p{N}])`, 'gu'),
      ' ',
    );
    if (without !== left) found.push(who);
    left = without;
  }
  return found;
}

export async function membersOf(tx: Scoped, talk: string): Promise<TalkMember[]> {
  const { rows } = await tx.query<TalkMember>(
    `select kind, id, follows, seen::float8 as seen from talk_members where case_id = $1 order by position`,
    [talk],
  );
  return rows;
}

/** These are in it from now on, and no one else. Who was there keeps what they chose and read. */
export async function place(tx: Scoped, talk: string, given: Who[]): Promise<void> {
  const members = once(given);
  const agents = members.flatMap((m) => (m.kind === 'agent' ? [m.id] : []));
  const there = await tx.query(
    `select 1 from agents where id = any($1::uuid[]) and (deleted_at is null
       or exists (select 1 from talk_members t where t.case_id = $2 and t.id = agents.id::text))`,
    [agents, talk],
  );
  if (there.rowCount !== agents.length) throw new KeteError('agent_unknown', 404);
  await tx.query('delete from talk_members where case_id = $1 and not id = any($2)', [
    talk,
    members.map((m) => m.id),
  ]);
  await tx.query(
    `insert into talk_members (case_id, space_id, kind, id)
     select $1, kete_space(), m ->> 'kind', m ->> 'id'
     from jsonb_array_elements($2::jsonb) with ordinality e(m, n) order by n
     on conflict (case_id, id) do nothing`,
    [talk, JSON.stringify(members)],
  );
}

type Held = Record<'agent' | 'team' | 'record' | 'pair', string | null> & { id: string };
async function hold(tx: Scoped, id: string): Promise<Held> {
  const { rows } = await tx.query<Held>(
    `select id, agent_id as agent, team_id as team, record_id as record, pair from cases
     where id = $1 and kind = 'talk' for update`,
    [id],
  );
  if (!rows[0]) throw new KeteError('case_unknown', 404);
  return rows[0];
}

/** How the talk of two people is found again, whoever looks for it. */
export const pairOf = (a: string, b: string) => [a, b].sort().join(' ');

/** Opens a talk between these. Between two people there is one, that lasts: it is found again. */
export async function openTalk(
  tx: Scoped,
  input: { by: Actor; with: Who[]; title?: string | undefined; group?: boolean | undefined },
): Promise<string> {
  const others = once(read(Members, input.with)).filter((m) => m.id !== input.by.id);
  if (!others.length) throw new KeteError('bad_request');
  const me = { kind: input.by.kind as Who['kind'], id: input.by.id };
  const only = others.length === 1 && !input.group ? others[0]! : null;
  const pair = only?.kind === 'person' ? pairOf(me.id, only.id) : null;
  if (pair) {
    const known = await tx.query<{ id: string }>('select id from cases where pair = $1', [pair]);
    if (known.rows[0]) return known.rows[0].id;
  }
  const { rows } = await tx.query<{ id: string }>(
    `insert into cases (space_id, kind, title, agent_id, pair, created_by)
     values (kete_space(), 'talk', $1, $2, $3, $4)
     on conflict (space_id, pair) where pair is not null do nothing returning id`,
    [
      (input.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 200),
      only?.kind === 'agent' ? only.id : null,
      pair,
      JSON.stringify(input.by),
    ],
  );
  // The other person began it at the same moment.
  if (!rows[0]) throw new KeteError('busy', 409);
  const { id } = rows[0];
  await place(tx, id, [me, ...others]);
  // Closed once its members are there: whoever opens it is one of them.
  await tx.query('update cases set private = true where id = $1', [id]);
  return id;
}

/** The talk of a team: one, whose members are those of the team, and that nobody else reads. */
export async function teamTalk(tx: Scoped, team: string, by: Actor): Promise<string> {
  const { rowCount: inIt } = await tx.query(
    `select 1 from teams where id = $1
       and ($2 = 'system' or definition -> 'members' @> jsonb_build_array(jsonb_build_object('id', $3::text)))`,
    [team, by.kind, by.id],
  );
  if (!inIt) throw new KeteError('not_in_team', 403);
  const { rows } = await tx.query<{ id: string }>(
    `insert into cases (space_id, kind, title, team_id, created_by)
     select kete_space(), 'talk', '', id, $2 from teams where id = $1
     on conflict (team_id) where team_id is not null do update set team_id = excluded.team_id
     returning id`,
    [team, JSON.stringify(by)],
  );
  if (!rows[0]) throw new KeteError('team_unknown', 404);
  await followTeams(tx);
  // Closed once its members are there, as any other.
  await tx.query('update cases set private = true where id = $1 and not private', [rows[0].id]);
  return rows[0].id;
}

/** The talk held on a record: one, that everyone may read. */
export async function recordTalk(tx: Scoped, record: string, by: Actor): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(
    `insert into cases (space_id, kind, title, record_id, created_by)
     select kete_space(), 'talk', left(title, 200), id, $2 from records where id = $1 and deleted_at is null
     on conflict (record_id) where record_id is not null do update set record_id = excluded.record_id
     returning id`,
    [record, JSON.stringify(by)],
  );
  if (!rows[0]) throw new KeteError('record_unknown', 404);
  return rows[0].id;
}

export const talkOn = async (tx: Scoped, record: string): Promise<string | null> =>
  (await tx.query<{ id: string }>('select id from cases where record_id = $1', [record])).rows[0]
    ?.id ?? null;

/** These come in, beside those who are there. */
export async function join(tx: Scoped, talk: string, who: Who[]): Promise<void> {
  await tx.query(
    `insert into talk_members (case_id, space_id, kind, id)
     select $1, kete_space(), m ->> 'kind', m ->> 'id'
     from jsonb_array_elements($2::jsonb) with ordinality e(m, n) order by n
     on conflict (case_id, id) do nothing`,
    [talk, JSON.stringify(who)],
  );
}

/** Brings the talk of every team to the members the team has now. */
export async function followTeams(tx: Scoped): Promise<void> {
  const now = `select c.id as case_id, m ->> 'kind' as kind, m ->> 'id' as id, n
    from cases c join teams g on g.id = c.team_id,
      jsonb_array_elements(g.definition -> 'members') with ordinality e(m, n)`;
  await tx.query(
    `delete from talk_members t using cases c where c.id = t.case_id and c.team_id is not null
       and not exists (select 1 from (${now}) w where w.case_id = t.case_id and w.id = t.id)`,
  );
  await tx.query(
    `insert into talk_members (case_id, space_id, kind, id)
     select case_id, kete_space(), kind, id from (${now}) w order by n
     on conflict (case_id, id) do nothing`,
  );
}

/** The team is gone; what was said stays with those who were in it. */
export async function leaveTeam(tx: Scoped, team: string): Promise<void> {
  await tx.query(
    `update cases set team_id = null, private = true,
       title = coalesce((select name from teams where id = $1), title) where team_id = $1`,
    [team],
  );
}

/** Who is in a group. A talk of two is another one with more people; a team decides of its own. */
export async function setMembers(tx: Scoped, id: string, given: unknown): Promise<void> {
  const held = await hold(tx, id);
  if (held.agent || held.team || held.record || held.pair) throw new KeteError('not_a_group', 409);
  await place(tx, id, read(Members, given));
}

/** Someone goes away. The last person to leave closes the door: no one can read it any more. */
export async function leaveTalk(tx: Scoped, id: string, who: string): Promise<void> {
  const held = await hold(tx, id);
  if (held.agent || held.team || held.pair) throw new KeteError('not_a_group', 409);
  await tx.query('delete from talk_members where case_id = $1 and id = $2', [id, who]);
}

export async function setFollows(
  tx: Scoped,
  id: string,
  who: string,
  follows: Follows,
): Promise<void> {
  await hold(tx, id);
  const { rowCount } = await tx.query(
    `update talk_members set follows = $3 where case_id = $1 and id = $2 and kind = 'agent'`,
    [id, who, follows],
  );
  if (!rowCount) throw new KeteError('agent_unknown', 404);
}

/** Someone read it to the end. Tells whether that was new. */
export async function markSeen(tx: Scoped, id: string, who: string): Promise<boolean> {
  const { rowCount } = await tx.query(
    `update talk_members t set seen = m.last
     from (select max(position) as last from messages where case_id = $1) m
     where t.case_id = $1 and t.id = $2 and m.last > t.seen`,
    [id, who],
  );
  return !!rowCount;
}

/** Whoever spoke last there, among the people. */
export const lastPerson = async (tx: Scoped, talk: string): Promise<string | undefined> =>
  (
    await tx.query<{ id: string }>(
      `select actor ->> 'id' as id from messages
       where case_id = $1 and actor ->> 'kind' = 'person' order by position desc limit 1`,
      [talk],
    )
  ).rows[0]?.id;
