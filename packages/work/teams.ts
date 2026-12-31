import { KeteError, type Scoped } from '@kete/core';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { type Attribution, type Someone, TeamDefinition } from './domain.ts';
import type { HeldAttribution } from './model.ts';
import { known, read } from './read.ts';
import { stillThere } from './skills.ts';
import { follow, leavePlace } from './channels.ts';

export interface Team {
  id: string;
  definition: TeamDefinition;
  /** The team it depends on. */
  parent: string | null;
  /** Its conversation, once someone began it. */
  talk: string | null;
}
const TEAM = `id, definition, parent_id as parent,
  (select c.id from cases c where c.team_id = teams.id) as talk`;

export async function teams(tx: Scoped): Promise<Team[]> {
  const { rows } = await tx.query<Team>(`select ${TEAM} from teams order by created_at, id`);
  return known(TeamDefinition, rows);
}

export async function teamsOf(tx: Scoped, who: z.output<typeof Someone>): Promise<Team[]> {
  const { rows } = await tx.query<Team>(
    `select ${TEAM} from teams where definition -> 'members' @> $1::jsonb order by created_at, id`,
    [JSON.stringify([{ kind: who.kind, id: who.id }])],
  );
  return known(TeamDefinition, rows);
}

export interface TeamInput {
  id?: string;
  definition: z.input<typeof TeamDefinition>;
  /** Left out: as it was. */
  parent?: string | null | undefined;
}
/** What a team needs of those who hold attributions. */
interface Attributions {
  attributions(tx: Scoped): Promise<HeldAttribution[]>;
  saveAttribution(
    tx: Scoped,
    input: Pick<HeldAttribution, 'id' | 'enabled' | 'definition' | 'team' | 'role'>,
  ): Promise<unknown>;
}

/** Whoever leads it or holds a role is of it, and nobody is in it twice. */
function whole(given: TeamDefinition): TeamDefinition {
  const members = given.members.filter(
    (m, i, all) => all.findIndex((o) => o.kind === m.kind && o.id === m.id) === i,
  );
  const isIn = (id: string | null) => !id || members.some((m) => m.id === id);
  if (!isIn(given.lead) || given.roles.some((r) => !isIn(r.who)))
    throw new KeteError('not_a_member', 400);
  if (new Set(given.roles.map((r) => r.id)).size !== given.roles.length)
    throw new KeteError('bad_request');
  return { ...given, members };
}

export async function saveTeam(tx: Scoped, input: TeamInput, held: Attributions): Promise<Team> {
  const given = whole(read(TeamDefinition, input.definition));
  const definition = { ...given, skills: await stillThere(tx, given.skills) };
  // One change of the structure at a time: two of them could otherwise close a circle together.
  await tx.query(`select pg_advisory_xact_lock(hashtextextended('teams' || kete_space(), 0))`);
  const agents = definition.members.flatMap((m) => (m.kind === 'agent' ? [m.id] : []));
  const found = await tx.query(
    'select 1 from agents where id = any($1::uuid[]) and deleted_at is null',
    [agents],
  );
  if (found.rowCount !== agents.length) throw new KeteError('agent_unknown', 404);
  const all = await teams(tx);
  const was = all.find((g) => g.id === input.id);
  if (input.id && !was) throw new KeteError('team_unknown', 404);
  const id = input.id ?? randomUUID();
  const parent = input.parent === undefined ? (was?.parent ?? null) : input.parent;
  for (let up = parent, left = all.length; up; left--) {
    if (up === id || left < 0) throw new KeteError('team_circle', 409);
    const above = all.find((g) => g.id === up);
    if (!above) throw new KeteError('team_unknown', 404);
    up = above.parent;
  }
  const moving = was ? await handOver(tx, id, definition, held) : [];
  const { rows } = await tx
    .query<Team>(
      was
        ? `update teams set name = $2, definition = $3, parent_id = $4 where id = $1 returning ${TEAM}`
        : `insert into teams (id, space_id, name, definition, parent_id)
           values ($1, kete_space(), $2, $3, $4) returning ${TEAM}`,
      [id, definition.name, JSON.stringify(definition), parent],
    )
    .catch((error: { constraint?: string }) => {
      if (error.constraint === 'teams_name') throw new KeteError('name_taken', 409);
      throw error;
    });
  for (const a of moving) await held.saveAttribution(tx, a);
  await follow(tx);
  return rows[0]!;
}

/** What a role answers for goes to whoever holds it now. Nothing is ever left to no one. */
async function handOver(
  tx: Scoped,
  team: string,
  { members, roles }: TeamDefinition,
  { attributions }: Attributions,
) {
  const next = [];
  for (const a of (await attributions(tx)).filter((a) => a.team === team)) {
    // Nobody holds it: it stays, whoever comes and goes.
    if (a.definition.holder.kind === 'auto') continue;
    const role = roles.find((r) => r.id === a.role);
    const holder = role ? members.find((m) => m.id === role.who) : a.definition.holder;
    if (!holder) throw new KeteError('role_in_charge', 409, { attribution: a.definition.name });
    if (!members.some((m) => m.id === holder.id))
      throw new KeteError('member_in_charge', 409, { attribution: a.definition.name });
    // A role that goes leaves its work to whoever does it.
    if (holder.id === a.definition.holder.id && a.role === (role?.id ?? null)) continue;
    const definition: Attribution = {
      ...a.definition,
      holder,
      // What an agent was allowed was given to this agent.
      ...(holder.id !== a.definition.holder.id && {
        rights:
          holder.kind === 'person'
            ? {}
            : Object.fromEntries(
                Object.entries(a.definition.rights).filter(([, right]) => right !== 'alone'),
              ),
      }),
      result: {
        ...a.definition.result,
        review: holder.kind === 'agent' && a.definition.result.review,
      },
    };
    next.push({ ...a, definition, role: role?.id ?? null });
  }
  return next;
}

/** Those below it depend from then on on the one above. */
export async function removeTeam(tx: Scoped, id: string): Promise<void> {
  await leavePlace(tx, { team: id });
  await tx.query(
    `update teams set parent_id = (select parent_id from teams where id = $1) where parent_id = $1`,
    [id],
  );
  await tx.query('update attributions set role_id = null where team_id = $1', [id]);
  if (!(await tx.query('delete from teams where id = $1', [id])).rowCount)
    throw new KeteError('team_unknown', 404);
}

/** Someone who is no longer there leaves every team, and the roles they held are free. */
export async function leaveTeams(tx: Scoped, id: string): Promise<void> {
  for (const { id: team, definition: d } of await teams(tx)) {
    if (!d.members.some((m) => m.id === id)) continue;
    await tx.query('update teams set definition = $2 where id = $1', [
      team,
      JSON.stringify({
        ...d,
        members: d.members.filter((m) => m.id !== id),
        lead: d.lead === id ? null : d.lead,
        roles: d.roles.map((r) => (r.who === id ? { ...r, who: null } : r)),
      }),
    ]);
  }
  await follow(tx);
}
