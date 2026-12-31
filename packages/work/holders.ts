// Who answers for what: agents and attributions.
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { KeteError, type Scoped } from '@kete/core';
import type { z } from 'zod';
import { createDoing } from './doing.ts';
import { AgentDefinition, Attribution, HOUR_CAME, RECORD_MOVED } from './domain.ts';
import { read as check, known as asKnown } from './read.ts';
import { stillThere } from './skills.ts';
import { setAlarm } from './starts.ts';
import { leaveTeams, saveTeam, type TeamInput, teams, teamsOf } from './teams.ts';
import {
  type Agent,
  type RankedAgent,
  type HeldAttribution,
  AGENT,
  json,
  type Kit,
} from './model.ts';

export function createHolders(kit: Kit) {
  const { base, kinds, signal } = kit;
  const doing = createDoing(kit);
  async function agents(tx: Scoped): Promise<RankedAgent[]> {
    const { rows } = await tx.query<RankedAgent>(
      `select ${AGENT}, rank from (
         select *, (row_number() over (order by created_at, id))::int - 1 as rank from agents) a
       where deleted_at is null order by rank`,
    );
    return asKnown(AgentDefinition, rows);
  }
  /** Also finds one that left: what it did still bears its name. */
  async function agent(tx: Scoped, id: string): Promise<Agent & { gone: boolean }> {
    const { rows } = await tx.query<Agent & { gone: boolean }>(
      `select ${AGENT}, deleted_at is not null as gone from agents where id = $1`,
      [id],
    );
    if (!rows[0]) throw new KeteError('agent_unknown', 404);
    return asKnown(AgentDefinition, rows)[0]!;
  }
  async function saveAgent(
    tx: Scoped,
    input: { id?: string; owner: string; definition: z.input<typeof AgentDefinition> },
  ): Promise<Agent> {
    const given = check(AgentDefinition, input.definition);
    const definition = { ...given, skills: await stillThere(tx, given.skills) };
    known(definition.rights);
    const values = [input.id ?? randomUUID(), definition.name, json(definition), input.owner];
    const { rows } = await tx
      .query<Agent>(
        input.id
          ? `update agents set name = $2, definition = $3, owner = $4
             where id = $1 and deleted_at is null returning ${AGENT}`
          : `insert into agents (id, space_id, name, definition, owner)
             values ($1, kete_space(), $2, $3, $4) returning ${AGENT}`,
        values,
      )
      .catch((error: { constraint?: string }) => {
        if (error.constraint === 'agents_name') throw new KeteError('name_taken', 409);
        throw error;
      });
    if (!rows[0]) throw new KeteError('agent_unknown', 404);
    return rows[0];
  }
  async function removeAgent(tx: Scoped, id: string): Promise<void> {
    if ((await attributions(tx)).some((a) => a.definition.holder.id === id))
      throw new KeteError('agent_in_charge', 409);
    const gone = await tx.query(
      'update agents set deleted_at = now() where id = $1 and deleted_at is null',
      [id],
    );
    if (!gone.rowCount) throw new KeteError('agent_unknown', 404);
    await leaveTeams(tx, id);
  }
  const known = (rights: Record<string, unknown>) => {
    const strange = Object.keys(rights).find((name) => !kinds.has(name));
    if (strange) throw new KeteError('action_unknown', 400, { action: strange });
  };
  async function attributions(tx: Scoped): Promise<HeldAttribution[]> {
    const { rows } = await tx.query<HeldAttribution>(
      `select a.id, a.version, a.enabled, a.team_id as team, a.role_id as role, v.definition
       from attributions a
       join attribution_versions v on v.attribution_id = a.id and v.version = a.version
       where a.deleted_at is null order by a.created_at, a.id`,
    );
    return asKnown(Attribution, rows);
  }
  async function saveAttribution(
    tx: Scoped,
    input: {
      id?: string;
      definition: z.input<typeof Attribution>;
      enabled?: boolean;
      /** Left out: where it was, or the only team of whoever holds it. */
      team?: string | null | undefined;
      role?: string | null | undefined;
    },
  ): Promise<HeldAttribution> {
    let definition = check(Attribution, input.definition);
    known(definition.rights);
    if (definition.holder.kind === 'agent' && (await agent(tx, definition.holder.id)).gone)
      throw new KeteError('agent_unknown', 404);
    // One attribution answers for a result: two would overwrite each other.
    const all = await attributions(tx);
    const others = all.filter((a) => a.id !== input.id);
    const same = others.find((a) => a.definition.result.fact === definition.result.fact);
    if (same) throw new KeteError('fact_taken', 409, { attribution: same.definition.name });
    if ([RECORD_MOVED, HOUR_CAME].includes(definition.result.fact))
      throw new KeteError('fact_taken', 409);
    if (definition.wake.facts.includes(definition.result.fact))
      throw new KeteError('wakes_itself', 400);
    const { start } = definition.wake;
    // Asked once now: a model or a field that is not there is refused here, not in the night.
    if (start?.on === 'record') {
      await base.count(tx, { level: 'manage' }, { model: start.model, where: start.where });
      if (start.field)
        await base.summary(
          tx,
          { level: 'manage' },
          { model: start.model, where: [{ field: start.field, is: 'filled' }] },
        );
    }
    const fields = await doing.check(tx, definition, others);
    const review = definition.result.review && definition.holder.kind === 'agent';
    definition = { ...definition, result: { ...definition.result, fields, review } };
    const was = all.find((a) => a.id === input.id);
    const { team, role } = await placeIn(tx, definition, input, was);
    const enabled = input.enabled ?? true;
    let id = input.id;
    let version = 1;
    if (id) {
      const { rows } = await tx.query<{ version: number }>(
        `update attributions set version = version + 1, enabled = $2, team_id = $3, role_id = $4
         where id = $1 and deleted_at is null returning version`,
        [id, enabled, team, role],
      );
      if (!rows[0]) throw new KeteError('attribution_unknown', 404);
      version = rows[0].version;
    } else {
      id = randomUUID();
      await tx.query(
        `insert into attributions (id, space_id, enabled, team_id, role_id)
         values ($1, kete_space(), $2, $3, $4)`,
        [id, enabled, team, role],
      );
    }
    await tx.query(
      `insert into attribution_versions (attribution_id, version, space_id, definition)
       values ($1, $2, kete_space(), $3)`,
      [id, version, json(definition)],
    );
    // Another work, or another agent: what was seen of the one before says nothing of it.
    const work = ({ purpose, holder, result }: Attribution) => [purpose, holder, result];
    if (was && !isDeepStrictEqual(work(was.definition), work(definition))) await startOver(tx, id);
    const at = await setAlarm(tx, id, enabled && start?.on === 'time' ? start : null);
    if (at) await signal(tx, { kind: 'due', at });
    return { id, version, enabled, definition, team, role };
  }
  /** Its team and its role. Whoever answers for it is of this team, and holds this role. */
  async function placeIn(
    tx: Scoped,
    { holder }: Attribution,
    asked: { team?: string | null | undefined; role?: string | null | undefined },
    was: HeldAttribution | undefined,
  ): Promise<{ team: string | null; role: string | null }> {
    if (holder.kind === 'auto') {
      const team = asked.team === undefined ? (was?.team ?? null) : asked.team;
      if (team && !(await teams(tx)).some((g) => g.id === team))
        throw new KeteError('team_unknown', 404);
      return { team, role: null };
    }
    const theirs = await teamsOf(tx, holder);
    if (asked.team === undefined) {
      const same = was?.definition.holder.id === holder.id;
      if (same) return { team: was!.team, role: was!.role };
      // Given to someone else: it stays in its team when they are of it, and leaves the role.
      const kept = theirs.find((g) => g.id === was?.team);
      return { team: kept?.id ?? (theirs.length === 1 ? theirs[0]!.id : null), role: null };
    }
    if (asked.team === null) return { team: null, role: null };
    const team = theirs.find((g) => g.id === asked.team);
    if (!team) throw new KeteError('holder_outside_team', 409);
    const role = asked.role ?? null;
    if (role && team.definition.roles.find((r) => r.id === role)?.who !== holder.id)
      throw new KeteError('role_held_by_other', 409);
    return { team: team.id, role };
  }
  /** A person is asked again each time, and what was proposed about it no longer holds. */
  async function startOver(tx: Scoped, id: string): Promise<void> {
    await tx.query(
      `insert into trusts (space_id, attribution_id, agent_id)
       select kete_space(), $1, a.id from agents a join attribution_versions v on v.attribution_id = $1
         where v.definition #>> '{holder,id}' = a.id::text order by v.version desc limit 1
       on conflict (attribution_id) do update set agent_id = excluded.agent_id, state = 'asks',
         opens = '{}', since = now(), actor = null`,
      [id],
    );
    await tx.query(
      `update requests set state = 'withdrawn'
       where state = 'open' and kind = 'trust' and body ->> 'attribution' = $1`,
      [id],
    );
  }
  async function removeAttribution(tx: Scoped, id: string): Promise<void> {
    const gone = await tx.query(
      'update attributions set deleted_at = now() where id = $1 and deleted_at is null',
      [id],
    );
    if (!gone.rowCount) throw new KeteError('attribution_unknown', 404);
    await setAlarm(tx, id, null);
    await startOver(tx, id);
  }
  async function definitionOf(tx: Scoped, id: string, version: number): Promise<Attribution> {
    const { rows } = await tx.query<{ definition: Attribution }>(
      'select definition from attribution_versions where attribution_id = $1 and version = $2',
      [id, version],
    );
    return rows[0]!.definition;
  }
  const presentPlan = async (tx: Scoped) =>
    Object.fromEntries(
      (await attributions(tx)).filter((a) => a.enabled).map((a) => [a.id, a.version]),
    );

  return {
    agents,
    agent,
    saveAgent,
    removeAgent,
    attributions,
    saveAttribution,
    removeAttribution,
    definitionOf,
    presentPlan,
    saveTeam: (tx: Scoped, input: TeamInput) =>
      saveTeam(tx, input, { attributions, saveAttribution }),
  };
}
export type Holders = ReturnType<typeof createHolders>;
