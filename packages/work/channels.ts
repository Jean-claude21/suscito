// The talks a team, a project or the whole company keeps, and who is in them as people come and go.
import { type Actor, beyond, KeteError, type Scoped } from '@kete/core';
import { z } from 'zod';
import { Someone } from './domain.ts';
import type { Case, Kit } from './model.ts';
import { read } from './read.ts';
import { place, type Who } from './talks.ts';

/** `private`: those chosen, and no one else. `news`: the whole company reads, a few write. */
export type Channel = 'talk' | 'news' | 'private';
/** What a talk may belong to. */
export type Place = { team: string } | { project: string };

const Told = {
  name: z.string().trim().min(1).max(60),
  /** What it is for, in one sentence. */
  about: z.string().trim().max(200).default(''),
  /** Those invited by name, beside the team or the project. */
  members: z.array(Someone).max(60).default([]),
  /** In announcements, who writes. */
  publish: z.array(z.string().min(1).max(80)).max(60).default([]),
};
export const ChannelInput = z
  .object({
    ...Told,
    kind: z.enum(['talk', 'news', 'private']),
    team: z.uuid().nullable().default(null),
    project: z.uuid().nullable().default(null),
  })
  .refine((c) => !(c.team && c.project))
  // What everyone reads is kept nowhere; what a team reads needs a team.
  .refine((c) => (c.kind === 'news') === !(c.team || c.project) || c.kind === 'private');
export type ChannelInput = z.input<typeof ChannelInput>;
const ChannelChange = z.object(Told).partial();

/** Whom it holds: the members of what it belongs to, as they are now. */
const HOME = `select c.id as case_id, m ->> 'kind' as kind, m ->> 'id' as id, n
  from cases c
    left join teams g on g.id = coalesce(c.team_id, c.of_team)
    left join projects p on p.id = coalesce(c.project_id, c.of_project),
    jsonb_array_elements(coalesce(g.definition, p.definition) -> 'members') with ordinality e(m, n)
  where coalesce(c.team_id, c.of_team, c.project_id, c.of_project) is not null
    and c.channel is distinct from 'private'`;
/** Whoever comes later has not missed what was said before them. */
const ALREADY = `(select max(position) from messages where case_id = w.case_id and w.kind = 'person')`;

/** Brings the talks of every team and project to the members they have now. */
export const follow = (tx: Scoped): Promise<void> =>
  beyond(tx, async () => {
    await tx.query(
      `delete from talk_members t using cases c
       where t.home and c.id = t.case_id and c.channel is distinct from 'news'
         and not exists (select 1 from (${HOME}) w where w.case_id = t.case_id and w.id = t.id)`,
    );
    await tx.query(
      `insert into talk_members (case_id, space_id, kind, id, home, seen)
       select case_id, kete_space(), kind, id, true, coalesce(${ALREADY}, 0) from (${HOME}) w order by n
       on conflict (case_id, id) do nothing`,
    );
  });

/** The team or the project is gone; what was said stays with those who were in it. */
export const leavePlace = (tx: Scoped, at: Place): Promise<void> =>
  beyond(tx, async () => {
    const [what, id] = 'team' in at ? ['team', at.team] : ['project', at.project];
    await tx.query(
      `update talk_members t set home = false from cases c
       where c.id = t.case_id and $1 in (c.${what}_id, c.of_${what})`,
      [id],
    );
    await tx.query(
      `update cases set ${what}_id = null, private = true,
         title = coalesce((select name from ${what}s where id = $1), title) where ${what}_id = $1`,
      [id],
    );
    await tx.query(
      `update cases set of_${what} = null, channel = nullif(channel, 'talk') where of_${what} = $1`,
      [id],
    );
  });

/** Someone new: what is said to everyone is said to them too. */
export const arrive = (tx: Scoped, who: string): Promise<void> =>
  beyond(tx, async () => {
    await tx.query(
      `insert into talk_members (case_id, space_id, kind, id, home, posts, seen)
       select case_id, kete_space(), 'person', $1, true, false, coalesce(${ALREADY}, 0)
       from (select id as case_id, 'person' as kind from cases where channel = 'news') w
       on conflict (case_id, id) do nothing`,
      [who],
    );
  });
/** Someone gone from the company reads its announcements no more. */
export const depart = (tx: Scoped, who: string) =>
  beyond(tx, () => tx.query('delete from talk_members where home and id = $1', [who]));

/** A place exists, and this one is of it. `any`: they need not be. */
async function mustBeIn(tx: Scoped, at: Place, by: Actor, any: boolean): Promise<void> {
  const [what, id] = 'team' in at ? ['team', at.team] : ['project', at.project];
  const { rows } = await tx.query<{ here: boolean }>(
    `select definition -> 'members' @> jsonb_build_array(jsonb_build_object('id', $2::text)) as here
     from ${what}s where id = $1`,
    [id, by.id],
  );
  if (!rows[0]) throw new KeteError(`${what}_unknown`, 404);
  if (!any && by.kind !== 'system' && !rows[0].here) throw new KeteError('not_in_team', 403);
}
/** Closed once its members are there: whoever opens it is one of them. */
const close = (tx: Scoped, id: string) =>
  tx.query('update cases set private = true where id = $1 and not private', [id]);

/** The talk of a team or of a project: one, whose members are theirs, and that nobody else reads. */
export async function placeTalk(tx: Scoped, at: Place, by: Actor): Promise<string> {
  await mustBeIn(tx, at, by, false);
  const [column, id] = 'team' in at ? ['team_id', at.team] : ['project_id', at.project];
  const { rows } = await tx.query<{ id: string }>(
    `insert into cases (space_id, kind, title, ${column}, created_by)
     values (kete_space(), 'talk', '', $1, $2)
     on conflict (${column}) where ${column} is not null do update set ${column} = excluded.${column}
     returning id`,
    [id, JSON.stringify(by)],
  );
  await follow(tx);
  await close(tx, rows[0]!.id);
  return rows[0]!.id;
}

const taken = (error: { constraint?: string }): never => {
  if (error.constraint === 'cases_channel') throw new KeteError('name_taken', 409);
  throw error;
};

export function createChannels({ people, signal }: Kit) {
  /** Who writes in announcements: these, among the people of the company. */
  async function publishers(tx: Scoped, id: string, who: string[]): Promise<void> {
    const { rowCount } = await tx.query(
      `update talk_members set posts = id = any($2) where case_id = $1`,
      [id, who],
    );
    const { rowCount: some } = await tx.query(
      'select 1 from talk_members where case_id = $1 and posts limit 1',
      [id],
    );
    if (rowCount && !some) throw new KeteError('nobody_publishes', 400);
  }
  /** `manages`: may open one anywhere, and speak to the whole company. */
  async function openChannel(
    tx: Scoped,
    given: unknown,
    by: Actor,
    { manages }: { manages: boolean },
  ): Promise<string> {
    const { name, about, kind, team, project, members, publish } = read(ChannelInput, given);
    if (kind === 'news' && !manages) throw new KeteError('not_allowed', 403);
    const at = team ? { team } : project ? { project } : null;
    if (at) await mustBeIn(tx, at, by, manages);
    const { rows } = await tx
      .query<{ id: string }>(
        `insert into cases (space_id, kind, title, purpose, channel, of_team, of_project, created_by)
         values (kete_space(), 'talk', $1, $2, $3, $4, $5, $6) returning id`,
        [name, about, kind, team, project, JSON.stringify(by)],
      )
      .catch(taken);
    const { id } = rows[0]!;
    if (kind === 'news') {
      for (const p of (await people?.(tx)) ?? [])
        await tx.query(
          `insert into talk_members (case_id, space_id, kind, id, home)
           values ($1, kete_space(), 'person', $2, true)`,
          [id, p.id],
        );
      await publishers(tx, id, [by.id, ...publish]);
    } else {
      // The team first: whoever is of it and opens it leaves with it.
      await follow(tx);
      await place(tx, id, [{ kind: by.kind, id: by.id } as Who, ...members]);
    }
    await close(tx, id);
    await signal(tx, { kind: 'case.moved', case: id });
    return id;
  }
  async function setChannel(tx: Scoped, id: string, given: unknown, by: Actor): Promise<void> {
    const { name, about, members, publish } = read(ChannelChange, given);
    const { rows } = await tx
      .query<Pick<Case, 'channel'>>(
        `update cases set title = coalesce($2, title), purpose = coalesce($3, purpose)
       where id = $1 and channel is not null returning channel`,
        [id, name ?? null, about ?? null],
      )
      .catch(taken);
    if (!rows[0]) throw new KeteError('case_unknown', 404);
    if (rows[0].channel === 'news') {
      if (publish) await publishers(tx, id, publish);
    } else if (members) await place(tx, id, [{ kind: by.kind, id: by.id } as Who, ...members]);
    await signal(tx, { kind: 'case.moved', case: id });
  }
  /** Whether this one decides of it: anyone who is in it, but in announcements whoever publishes. */
  async function tends(tx: Scoped, id: string, who: string): Promise<boolean> {
    const { rowCount } = await tx.query(
      `select 1 from cases c where id = $1 and (channel is distinct from 'news'
         or exists (select 1 from talk_members t where t.case_id = c.id and t.id = $2 and t.posts))`,
      [id, who],
    );
    return !!rowCount;
  }
  return { openChannel, setChannel, tends };
}
