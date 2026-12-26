import { KeteError, type Scoped } from '@kete/core';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { TeamDefinition } from './domain.ts';
import { known, read } from './read.ts';
import { followTeams, leaveTeam } from './talks.ts';

export interface Team {
  id: string;
  definition: TeamDefinition;
  /** Its conversation, once someone began it. */
  talk: string | null;
}
const TEAM = 'id, definition, (select c.id from cases c where c.team_id = teams.id) as talk';

export async function teams(tx: Scoped): Promise<Team[]> {
  const { rows } = await tx.query<Team>(`select ${TEAM} from teams order by created_at, id`);
  return known(TeamDefinition, rows);
}

export async function teamsOf(tx: Scoped, agent: string): Promise<Team[]> {
  const { rows } = await tx.query<Team>(
    `select ${TEAM} from teams where definition -> 'members' @> $1::jsonb order by created_at, id`,
    [JSON.stringify([{ kind: 'agent', id: agent }])],
  );
  return known(TeamDefinition, rows);
}

export async function saveTeam(
  tx: Scoped,
  input: { id?: string; definition: z.input<typeof TeamDefinition> },
): Promise<Team> {
  const given = read(TeamDefinition, input.definition);
  const definition = {
    ...given,
    members: given.members.filter(
      (m, i, all) => all.findIndex((o) => o.kind === m.kind && o.id === m.id) === i,
    ),
  };
  const agents = definition.members.flatMap((m) => (m.kind === 'agent' ? [m.id] : []));
  const found = await tx.query(
    'select 1 from agents where id = any($1::uuid[]) and deleted_at is null',
    [agents],
  );
  if (found.rowCount !== agents.length) throw new KeteError('agent_unknown', 404);
  const { rows } = await tx
    .query<Team>(
      input.id
        ? `update teams set name = $2, definition = $3 where id = $1 returning ${TEAM}`
        : `insert into teams (id, space_id, name, definition) values ($1, kete_space(), $2, $3)
           returning ${TEAM}`,
      [input.id ?? randomUUID(), definition.name, JSON.stringify(definition)],
    )
    .catch((error: { constraint?: string }) => {
      if (error.constraint === 'teams_name') throw new KeteError('name_taken', 409);
      throw error;
    });
  if (!rows[0]) throw new KeteError('team_unknown', 404);
  await followTeams(tx);
  return rows[0];
}

export async function removeTeam(tx: Scoped, id: string): Promise<void> {
  await leaveTeam(tx, id);
  if (!(await tx.query('delete from teams where id = $1', [id])).rowCount)
    throw new KeteError('team_unknown', 404);
}

/** Someone who is no longer there leaves every team. */
export async function leaveTeams(tx: Scoped, id: string): Promise<void> {
  await tx.query(
    `update teams set definition = jsonb_set(definition, '{members}', coalesce(
         (select jsonb_agg(m order by n) from jsonb_array_elements(definition -> 'members')
            with ordinality e(m, n) where m ->> 'id' <> $1), '[]'))
     where definition -> 'members' @> jsonb_build_array(jsonb_build_object('id', $1::text))`,
    [id],
  );
  await followTeams(tx);
}
