// Who answers for what: agents and attributions.
import { randomUUID } from 'node:crypto';
import { KeteError, type Scoped } from '@kete/core';
import type { z } from 'zod';
import { AgentDefinition, Attribution, HOUR_CAME, RECORD_MOVED } from './domain.ts';
import { read as check, known as asKnown } from './read.ts';
import { setAlarm } from './starts.ts';
import { leaveTeams } from './teams.ts';
import {
  type Agent,
  type RankedAgent,
  type HeldAttribution,
  AGENT,
  json,
  type Kit,
} from './model.ts';

export function createHolders({ base, kinds, signal }: Kit) {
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
    const definition = check(AgentDefinition, input.definition);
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
      `select a.id, a.version, a.enabled, v.definition from attributions a
       join attribution_versions v on v.attribution_id = a.id and v.version = a.version
       where a.deleted_at is null order by a.created_at, a.id`,
    );
    return asKnown(Attribution, rows);
  }
  async function saveAttribution(
    tx: Scoped,
    input: { id?: string; definition: z.input<typeof Attribution>; enabled?: boolean },
  ): Promise<HeldAttribution> {
    const definition = check(Attribution, input.definition);
    known(definition.rights);
    if (definition.holder.kind === 'agent' && (await agent(tx, definition.holder.id)).gone)
      throw new KeteError('agent_unknown', 404);
    // One attribution answers for a result: two would overwrite each other.
    const others = (await attributions(tx)).filter((a) => a.id !== input.id);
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
    const enabled = input.enabled ?? true;
    let id = input.id;
    let version = 1;
    if (id) {
      const { rows } = await tx.query<{ version: number }>(
        `update attributions set version = version + 1, enabled = $2
         where id = $1 and deleted_at is null returning version`,
        [id, enabled],
      );
      if (!rows[0]) throw new KeteError('attribution_unknown', 404);
      version = rows[0].version;
    } else {
      id = randomUUID();
      await tx.query(
        'insert into attributions (id, space_id, enabled) values ($1, kete_space(), $2)',
        [id, enabled],
      );
    }
    await tx.query(
      `insert into attribution_versions (attribution_id, version, space_id, definition)
       values ($1, $2, kete_space(), $3)`,
      [id, version, json(definition)],
    );
    const at = await setAlarm(tx, id, enabled && start?.on === 'time' ? start : null);
    if (at) await signal(tx, { kind: 'due', at });
    return { id, version, enabled, definition };
  }
  async function removeAttribution(tx: Scoped, id: string): Promise<void> {
    const gone = await tx.query(
      'update attributions set deleted_at = now() where id = $1 and deleted_at is null',
      [id],
    );
    if (!gone.rowCount) throw new KeteError('attribution_unknown', 404);
    await setAlarm(tx, id, null);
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
  };
}
export type Holders = ReturnType<typeof createHolders>;
