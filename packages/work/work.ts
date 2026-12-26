import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import {
  type Access,
  applyValues,
  type Base,
  type Change,
  type Fields,
  type ValueProblem,
  type Values,
} from '@kete/base';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import type { z } from 'zod';
import {
  AgentDefinition,
  Attribution,
  type FactRef,
  latest,
  rightOf,
  standing,
  wakeKey,
  wakeUp,
} from './domain.ts';
import { read as check, known as asKnown } from './read.ts';
import {
  leaveTalk,
  markSeen,
  membersOf,
  type Named,
  namedIn,
  openTalk,
  pairOf,
  setFollows,
  setMembers,
  type TalkMember,
  teamTalk,
  type Who,
} from './talks.ts';
import { leaveTeams, removeTeam, saveTeam, teams, teamsOf } from './teams.ts';

export interface Agent {
  id: string;
  owner: string;
  definition: AgentDefinition;
}
/** `rank`: its place among all those the company ever had. It never changes. */
export type RankedAgent = Agent & { rank: number };
export interface HeldAttribution {
  id: string;
  version: number;
  enabled: boolean;
  definition: Attribution;
}
export interface Case {
  id: string;
  kind: 'case' | 'talk';
  title: string;
  state: 'open' | 'closed';
  /** The one agent a person talks to. In a group there may be several: see `members`. */
  agent: string | null;
  by: Actor;
  created: Date;
  moved: Date;
  /** Only those who are in it know of it. */
  private: boolean;
  /** The talk of a team. */
  team: string | null;
  /** Several people and agents, chosen freely: one may come in, go, and rename it. */
  group: boolean;
  members: TalkMember[];
}
/** As it stands in a list, for who looks. */
export type Listed = Case & {
  waiting: number;
  working: number;
  /** What others said since they last read it, when they are in it. */
  unread: number;
  last: { actor: Actor; text: string } | null;
};
export interface Fact extends FactRef {
  id: string;
  case: string;
  values: Values;
  outside: boolean;
  actor: Actor;
  run: string | null;
  at: Date;
}
export type RunState = 'ready' | 'running' | 'done' | 'asked' | 'failed' | 'dropped' | 'skipped';
export interface Run {
  id: string;
  case: string;
  attribution: string | null;
  attributionVersion: number | null;
  agent: string | null;
  owner: string | null;
  state: RunState;
  woken: FactRef[];
  note: { question: string; answer: string } | null;
  refusals: number;
  attempts: number;
  /** Whether it has to answer. In a group, an agent that is not named may stay silent. */
  must: boolean;
  notBefore: Date | null;
  problem: string | null;
  created: Date;
  started: Date | null;
  ended: Date | null;
}
export type ActionState =
  'asked' | 'ready' | 'doing' | 'done' | 'failed' | 'unsure' | 'refused' | 'withdrawn';
export interface Action {
  id: string;
  case: string;
  run: string;
  name: string;
  input: Values;
  key: string;
  state: ActionState;
  result: unknown;
  problem: string | null;
  at: Date;
}
export type RequestKind = 'action' | 'question' | 'result' | 'change' | 'trouble';
export interface Ask {
  id: string;
  case: string | null;
  run: string | null;
  action: string | null;
  change: string | null;
  kind: RequestKind;
  person: string;
  body: Record<string, unknown>;
  state: 'open' | 'answered' | 'withdrawn';
  answer: Record<string, unknown> | null;
  answeredBy: Actor | null;
  at: Date;
  /** Where it comes from, to say who asks. */
  caseTitle: string | null;
  agent: string | null;
  attribution: string | null;
}
export interface Message {
  id: string;
  case: string;
  actor: Actor;
  text: string;
  run: string | null;
  position: number;
  at: Date;
}

export interface ActionKind {
  name: string;
  /** What it does, in words an agent and a person understand. */
  title: string;
  fields: z.output<typeof Fields>;
}

/** What the application is told, inside the transaction. Reach outside only `afterCommit`. */
export type Signal =
  | { kind: 'run.ready'; owner: string }
  /** The subscription reached its limit: the work waits until then. */
  | { kind: 'run.limited'; case: string; owner: string; until: Date }
  | { kind: 'request.opened'; request: Ask }
  | { kind: 'action.ready'; action: string }
  | { kind: 'case.moved'; case: string }
  /** Someone read a talk to the end. */
  | { kind: 'talk.seen'; case: string; who: string };

export interface WorkOptions {
  base: Base;
  actions?: ActionKind[];
  tell?: (tx: Scoped, signal: Signal) => void | Promise<void>;
  /** Who answers for a person today: their replacement when they are away. */
  answersFor?: (tx: Scoped, person: string) => Promise<string>;
  /** The names of people, who are known to the application only. */
  peopleNames?: (tx: Scoped, ids: string[]) => Promise<Map<string, string>>;
}

/** Without news from a machine for this long, its run is taken back. */
export const LEASE_MINUTES = 5;
const PASSES = 3;
/** What an attribution may do in a row in one case before a person looks. */
const TURNS = 3;
/** How often agents may call one another in a talk without a word of a person. */
const CALLS = 6;

const AGENT = 'id, owner, definition';
const CASE = `id, kind, title, state, agent_id as agent, created_by as by,
  created_at as created, moved_at as moved, private, team_id as team,
  (kind = 'talk' and agent_id is null and team_id is null and pair is null) as "group",
  (select coalesce(jsonb_agg(jsonb_build_object('kind', t.kind, 'id', t.id, 'follows', t.follows,
     'seen', t.seen) order by t.position), '[]') from talk_members t where t.case_id = cases.id) as members`;
const FACT = 'id, case_id as "case", name, version, values, outside, actor, run_id as run, at';
const RUN = `id, case_id as "case", attribution_id as attribution,
  attribution_version as "attributionVersion", agent_id as agent, owner, state, woken, note, refusals,
  attempts, must, not_before as "notBefore", problem, created_at as created, started_at as started,
  ended_at as ended`;
const ACTION = 'id, case_id as "case", run_id as run, name, input, key, state, result, problem, at';
/** Trouble with an action knows the action, not its run. */
const ASK_RUN =
  'coalesce(requests.run_id, (select a.run_id from actions a where a.id = requests.action_id))';
const ASK = `id, case_id as "case", run_id as run, action_id as action, change_id as change, kind,
  person, body, state, answer, answered_by as "answeredBy", at,
  (select title from cases c where c.id = requests.case_id) as "caseTitle",
  (select r.agent_id from runs r where r.id = ${ASK_RUN}) as agent,
  (select v.definition ->> 'name' from runs r join attribution_versions v
     on v.attribution_id = r.attribution_id and v.version = r.attribution_version
   where r.id = ${ASK_RUN}) as attribution`;
const MESSAGE =
  'id, case_id as "case", actor, text, run_id as run, position::float8 as position, at';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const json = (value: unknown) => JSON.stringify(value);

export function createWork({ base, actions = [], tell, answersFor, peopleNames }: WorkOptions) {
  const kinds = new Map(actions.map((a) => [a.name, a]));
  const signal = async (tx: Scoped, s: Signal) => tell?.(tx, s);

  // ---- agents and attributions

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
    if (definition.wake.facts.includes(definition.result.fact))
      throw new KeteError('wakes_itself', 400);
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
    return { id, version, enabled, definition };
  }
  async function removeAttribution(tx: Scoped, id: string): Promise<void> {
    const gone = await tx.query(
      'update attributions set deleted_at = now() where id = $1 and deleted_at is null',
      [id],
    );
    if (!gone.rowCount) throw new KeteError('attribution_unknown', 404);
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

  // ---- cases

  /** Holds the case until the transaction ends: what happens in one case happens in order. */
  async function lockCase(
    tx: Scoped,
    id: string,
  ): Promise<Case & { plan: Record<string, number> }> {
    const { rows } = await tx.query<Case & { plan: Record<string, number> }>(
      `select ${CASE}, plan from cases where id = $1 for update`,
      [id],
    );
    if (!rows[0]) throw new KeteError('case_unknown', 404);
    return rows[0];
  }
  async function moved(tx: Scoped, id: string) {
    await tx.query('update cases set moved_at = now() where id = $1', [id]);
    await signal(tx, { kind: 'case.moved', case: id });
    // The one place machines are called: whatever became ready in this case, whoever it waits for.
    const { rows } = await tx.query<{ owner: string }>(
      `select distinct owner from runs r where case_id = $1 and state = 'ready' and owner is not null
         and (not_before is null or not_before <= now())
         and not exists (select 1 from runs o where o.case_id = $1 and o.state = 'running')`,
      [id],
    );
    for (const { owner } of rows) await signal(tx, { kind: 'run.ready', owner });
  }
  async function openCase(tx: Scoped, input: { title: string; by: Actor }): Promise<Case> {
    const { rows } = await tx.query<Case>(
      `insert into cases (space_id, title, plan, created_by)
       values (kete_space(), $1, $2, $3) returning ${CASE}`,
      [
        input.title.replace(/\s+/g, ' ').trim().slice(0, 200) || '…',
        json(await presentPlan(tx)),
        json(input.by),
      ],
    );
    await signal(tx, { kind: 'case.moved', case: rows[0]!.id });
    return rows[0]!;
  }
  /** A talk between people and agents, or the one of a team. Only those who are in it see it. */
  async function open(
    tx: Scoped,
    input: { by: Actor } & (
      { team: string } | { with: Who[]; title?: string | undefined; group?: boolean | undefined }
    ),
  ): Promise<Case> {
    const id =
      'team' in input ? await teamTalk(tx, input.team, input.by) : await openTalk(tx, input);
    await signal(tx, { kind: 'case.moved', case: id });
    const { rows } = await tx.query<Case>(`select ${CASE} from cases where id = $1`, [id]);
    return rows[0]!;
  }
  /** Changes who is in a talk, or what they are told of. */
  async function inTalk(tx: Scoped, id: string, change: () => Promise<void>): Promise<void> {
    await change();
    await signal(tx, { kind: 'case.moved', case: id });
  }
  async function seen(tx: Scoped, id: string, who: string): Promise<void> {
    if (await markSeen(tx, id, who)) await signal(tx, { kind: 'talk.seen', case: id, who });
  }
  /** Those who are in a talk, by name. One who left the company is not called any more. */
  async function present(tx: Scoped, members: TalkMember[]): Promise<Named[]> {
    const people = members.filter((m) => m.kind === 'person').map((m) => m.id);
    const names = new Map([
      ...(await agents(tx)).map((a) => [a.id, a.definition.name] as const),
      ...((await peopleNames?.(tx, people)) ?? []),
    ]);
    return members.flatMap(({ kind, id }) =>
      names.has(id) ? [{ kind, id, name: names.get(id)! }] : [],
    );
  }
  async function setCase(
    tx: Scoped,
    id: string,
    patch: { title?: string; state?: 'open' | 'closed' },
  ): Promise<void> {
    await lockCase(tx, id);
    if (patch.title?.trim())
      await tx.query('update cases set title = $2 where id = $1', [
        id,
        patch.title.trim().slice(0, 200),
      ]);
    if (patch.state) {
      await tx.query('update cases set state = $2 where id = $1', [id, patch.state]);
      if (patch.state === 'closed') {
        await tx.query(
          `update runs set state = 'dropped', ended_at = now(), token_hash = null
           where case_id = $1 and state in ('ready', 'running')`,
          [id],
        );
        await withdraw(tx, 'case_id = $1', [id]);
      }
    }
    await moved(tx, id);
  }
  /** Takes the present attributions, and wakes those that what is already known concerns. */
  async function replan(tx: Scoped, id: string): Promise<void> {
    const held = await lockCase(tx, id);
    if (held.kind === 'talk') throw new KeteError('not_a_case', 409);
    held.plan = await presentPlan(tx);
    await tx.query('update cases set plan = $2 where id = $1', [id, json(held.plan)]);
    for (const name of latest(await facts(tx, id)).keys()) await wake(tx, held, name);
    await moved(tx, id);
  }

  const facts = async (tx: Scoped, id: string) =>
    (
      await tx.query<Fact>(`select ${FACT} from facts where case_id = $1 order by at, version`, [
        id,
      ])
    ).rows;
  const runs = async (tx: Scoped, id: string) =>
    (await tx.query<Run>(`select ${RUN} from runs where case_id = $1 order by position`, [id]))
      .rows;

  // ---- facts, and what they wake

  /** Something happened. It is kept as a new version, and wakes whoever waits for it. */
  async function publish(
    tx: Scoped,
    input: {
      case: string;
      name: string;
      values: Values;
      by: Actor;
      outside?: boolean;
      run?: string;
      once?: string;
    },
  ): Promise<Fact> {
    const held = await lockCase(tx, input.case);
    if (input.once) {
      const before = await tx.query<Fact>(`select ${FACT} from facts where once = $1`, [
        input.once,
      ]);
      if (before.rows[0]) return before.rows[0];
    }
    if (held.state === 'closed')
      await tx.query(`update cases set state = 'open' where id = $1`, [held.id]);
    const last = latest(await facts(tx, held.id)).get(input.name);
    // Worked out again and found the same: what follows stands, nobody is woken for nothing.
    if (last && input.run && isDeepStrictEqual(last.values, input.values)) {
      await tx.query('update facts set run_id = $2 where id = $1', [last.id, input.run]);
      await sweep(tx, held.id);
      await moved(tx, held.id);
      return { ...last, run: input.run };
    }
    const { rows } = await tx.query<Fact>(
      `insert into facts (space_id, case_id, name, version, values, outside, actor, run_id, once)
       values (kete_space(), $1, $2, $3, $4, $5, $6, $7, $8) returning ${FACT}`,
      [
        held.id,
        input.name,
        (last?.version ?? 0) + 1,
        json(input.values),
        input.outside ?? false,
        json(input.by),
        input.run ?? null,
        input.once ?? null,
      ],
    );
    await sweep(tx, held.id);
    await wake(tx, held, input.name);
    await moved(tx, held.id);
    return rows[0]!;
  }

  async function wake(
    tx: Scoped,
    held: { id: string; plan: Record<string, number> },
    name: string,
  ) {
    const all = await facts(tx, held.id);
    for (const [id, version] of Object.entries(held.plan)) {
      const definition = await definitionOf(tx, id, version);
      const woken = wakeUp(definition.wake, name, all);
      if (woken) await start(tx, held.id, { id, version, definition }, woken);
    }
  }

  async function start(
    tx: Scoped,
    caseId: string,
    attribution: { id: string; version: number; definition: Attribution },
    woken: FactRef[],
    again?: { suffix: string; note: Run['note'] },
  ): Promise<void> {
    const { holder } = attribution.definition;
    const byAgent = holder.kind === 'agent' ? await agent(tx, holder.id) : null;
    const { rows } = await tx.query<Run>(
      `insert into runs (space_id, case_id, attribution_id, attribution_version, agent_id, owner,
         state, woken, note, key)
       values (kete_space(), $1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (case_id, key) do nothing returning ${RUN}`,
      [
        caseId,
        attribution.id,
        attribution.version,
        byAgent?.id ?? null,
        byAgent?.owner ?? null,
        byAgent ? 'ready' : 'asked',
        json(woken),
        again?.note ? json(again.note) : null,
        wakeKey(attribution.id, woken, again?.suffix),
      ],
    );
    const run = rows[0];
    if (!run) return;
    if (!byAgent) {
      await ask(tx, {
        case: caseId,
        run: run.id,
        kind: 'result',
        person: holder.id,
        body: {
          title: attribution.definition.name,
          purpose: attribution.definition.purpose,
          fields: attribution.definition.result.fields,
          values: {},
        },
      });
      return;
    }
    if (byAgent.gone) return trouble(tx, run, 'agent_gone');
    // Attributions that wake one another without anything new from outside: a person looks.
    const turns = await tx.query<{ n: number }>(
      `select count(*)::int as n from runs where attribution_id = $1 and case_id = $2 and created_at >
         coalesce((select max(at) from facts where case_id = $2 and run_id is null), '-infinity')`,
      [attribution.id, caseId],
    );
    if (!again && turns.rows[0]!.n > TURNS) return trouble(tx, run, 'going_round');
  }

  /** Takes back what a newer fact made wrong: work to do, questions, actions not yet accepted. */
  async function sweep(tx: Scoped, caseId: string) {
    const all = await runs(tx, caseId);
    const state = standing(await facts(tx, caseId), all);
    const stale = all.filter((r) => r.attribution && state.get(r.id) === 'stale').map((r) => r.id);
    if (!stale.length) return;
    await tx.query(
      `update runs set state = 'dropped', ended_at = now(), token_hash = null
       where id = any($1::uuid[]) and state in ('ready', 'running', 'asked')`,
      [stale],
    );
    await withdraw(tx, 'run_id = any($1::uuid[])', [stale]);
  }
  async function withdraw(tx: Scoped, where: string, params: unknown[]) {
    // What was written in the base is judged on its own: a change waiting stays.
    await tx.query(
      `update requests set state = 'withdrawn' where state = 'open' and kind <> 'change' and ${where}`,
      params,
    );
    await tx.query(
      `update actions set state = 'withdrawn', ended_at = now()
       where state in ('asked', 'ready') and ${where}`,
      params,
    );
  }

  // ---- requests to people

  async function ask(
    tx: Scoped,
    input: {
      case: string | null;
      run?: string;
      action?: string;
      change?: string;
      kind: RequestKind;
      person: string;
      body: Record<string, unknown>;
    },
  ): Promise<Ask> {
    const person = (await answersFor?.(tx, input.person)) ?? input.person;
    const { rows } = await tx.query<Ask>(
      `insert into requests (space_id, case_id, run_id, action_id, change_id, kind, person, body)
       values (kete_space(), $1, $2, $3, $4, $5, $6, $7) returning ${ASK}`,
      [
        input.case,
        input.run ?? null,
        input.action ?? null,
        input.change ?? null,
        input.kind,
        person,
        json(input.body),
      ],
    );
    await signal(tx, { kind: 'request.opened', request: rows[0]! });
    return rows[0]!;
  }

  async function trouble(tx: Scoped, run: Run, problem: string, detail?: string): Promise<void> {
    await tx.query(
      `update runs set state = 'failed', problem = $2, ended_at = now(), token_hash = null where id = $1`,
      [run.id, problem],
    );
    const definition = run.attribution
      ? await definitionOf(tx, run.attribution, run.attributionVersion!)
      : null;
    const person =
      run.owner ?? (definition?.holder.kind === 'person' ? definition.holder.id : 'nobody');
    await ask(tx, {
      case: run.case,
      run: run.id,
      kind: 'trouble',
      person,
      body: {
        title: definition?.name ?? '',
        problem,
        ...(detail ? { detail: detail.slice(0, 1000) } : {}),
        fields: definition?.result.fields ?? [],
      },
    });
  }

  async function requests(
    tx: Scoped,
    filter: { person?: string; case?: string; state?: Ask['state'] } = {},
  ): Promise<Ask[]> {
    const { rows } = await tx.query<Ask>(
      `select ${ASK} from requests
       where ($1::text is null or person = $1) and ($2::uuid is null or case_id = $2)
         and ($3::text is null or state = $3) order by position desc limit 200`,
      [filter.person ?? null, filter.case ?? null, filter.state ?? null],
    );
    return rows;
  }
  async function request(tx: Scoped, id: string): Promise<Ask> {
    const { rows } = await tx.query<Ask>(`select ${ASK} from requests where id = $1`, [id]);
    if (!rows[0]) throw new KeteError('request_unknown', 404);
    return rows[0];
  }

  /**
   * A person answers. `accept` with `values`: as they corrected it. `refuse` with a `text`: the agent
   * takes it up again with that remark. `text` alone answers a question.
   */
  async function answer(
    tx: Scoped,
    id: string,
    by: Actor,
    access: Access,
    given: {
      do: 'accept' | 'refuse' | 'reply' | 'retry' | 'skip';
      text?: string;
      values?: Record<string, unknown>;
    },
  ): Promise<void> {
    if (by.kind !== 'person') throw new KeteError('person_needed', 403);
    const first = await request(tx, id);
    if (first.case) await lockCase(tx, first.case);
    const { rows } = await tx.query<Ask>(`select ${ASK} from requests where id = $1 for update`, [
      id,
    ]);
    const asked = rows[0]!;
    if (asked.state === 'withdrawn') throw new KeteError('outdated', 409);
    if (asked.state === 'answered') throw new KeteError('already_decided', 409);
    const run = asked.run ? await runById(tx, asked.run) : null;
    if (run?.attribution && asked.kind !== 'change' && asked.kind !== 'trouble') {
      const where = standing(await facts(tx, run.case), await runs(tx, run.case)).get(run.id);
      // Something it rests on is being worked out again: wait for it rather than decide on sand.
      if (where === 'held') throw new KeteError('on_hold', 409);
      if (where === 'stale') throw new KeteError('outdated', 409);
    }
    const allowed: Record<RequestKind, string[]> = {
      action: ['accept', 'refuse'],
      change: ['accept', 'refuse'],
      result: ['accept', 'refuse'],
      question: ['reply'],
      trouble: ['accept', 'retry', 'skip'],
    };
    if (!allowed[asked.kind].includes(given.do)) throw new KeteError('bad_answer', 400);
    const text = given.text?.trim().slice(0, 4000) ?? '';
    const again = async (question: string) => {
      if (run) await restart(tx, run, asked.id, { question, answer: text });
    };

    switch (asked.kind) {
      case 'action': {
        const action = (
          await tx.query<Action>(`select ${ACTION} from actions where id = $1`, [asked.action])
        ).rows[0]!;
        if (given.do === 'accept') {
          const input = given.values
            ? checked(kinds.get(action.name)!.fields, { ...action.input, ...given.values })
            : action.input;
          await tx.query(`update actions set state = 'ready', input = $2 where id = $1`, [
            action.id,
            json(input),
          ]);
          await signal(tx, { kind: 'action.ready', action: action.id });
        } else {
          await tx.query(
            `update actions set state = 'refused', ended_at = now(), problem = $2 where id = $1`,
            [action.id, text || null],
          );
          if (text) await again(`Refused: ${action.name}`);
        }
        break;
      }
      case 'change':
        await base.decide(tx, access, asked.change!, { by, accept: given.do === 'accept' });
        if (given.do === 'refuse' && text) await again('Your change was refused');
        break;
      case 'question':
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
        if (given.do === 'refuse') {
          // Someone who holds an attribution does it; only an agent's work can be sent back.
          if (!run?.agent || !text) throw new KeteError('bad_answer', 400);
          await again('Your result was sent back');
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
            ...(given.values ? { values: given.values } : {}),
          }),
          json(by),
        ],
      );
    }
  }

  async function restart(
    tx: Scoped,
    run: Run,
    suffix: string,
    note: { question: string; answer: string },
  ) {
    const kept = note.question || note.answer ? note : null;
    if (run.attribution) {
      const definition = await definitionOf(tx, run.attribution, run.attributionVersion!);
      const attribution = { id: run.attribution, version: run.attributionVersion!, definition };
      return start(tx, run.case, attribution, run.woken, { suffix, note: kept });
    }
    await tx.query(
      `insert into runs (space_id, case_id, agent_id, owner, state, note, key)
       values (kete_space(), $1, $2, $3, 'ready', $4, $5) on conflict (case_id, key) do nothing`,
      [run.case, run.agent, run.owner, kept ? json(kept) : null, `talk|${suffix}`],
    );
  }
  /** Goes on without it. What it had found before, if anything, stands. */
  async function skip(tx: Scoped, run: Run) {
    await tx.query(`update runs set state = 'skipped' where id = $1`, [run.id]);
    if (!run.attribution) return;
    const { result } = await definitionOf(tx, run.attribution, run.attributionVersion!);
    const last = latest(await facts(tx, run.case)).get(result.fact);
    if (last) await tx.query('update facts set run_id = $2 where id = $1', [last.id, run.id]);
  }

  // ---- conversation

  /** Says something in a case. In a talk, every agent present is told, as it chose to be. */
  async function say(
    tx: Scoped,
    input: {
      case: string;
      actor: Actor;
      text: string;
      run?: string;
      /** Something else than words comes with it: they may be missing. */
      bare?: boolean;
    },
  ): Promise<Message> {
    if (!input.text.trim() && !input.bare) throw new KeteError('empty_message');
    const held = await lockCase(tx, input.case);
    const { rows } = await tx.query<Message>(
      `insert into messages (space_id, case_id, actor, text, run_id)
       values (kete_space(), $1, $2, $3, $4) returning ${MESSAGE}`,
      [held.id, json(input.actor), input.text.trim().slice(0, 40_000), input.run ?? null],
    );
    if (held.kind === 'talk') {
      await markSeen(tx, held.id, input.actor.id);
      await call(tx, held, rows[0]!);
    }
    await moved(tx, held.id);
    return rows[0]!;
  }
  /**
   * Tells the agents of a talk. Alone with a person, or named, an agent answers; otherwise it reads and
   * may stay silent. What an agent says calls only those it names, and not for ever.
   */
  async function call(tx: Scoped, talk: Case, said: Message): Promise<void> {
    if (talk.agent && (await agent(tx, talk.agent)).gone) throw new KeteError('agent_unknown', 404);
    const byPerson = said.actor.kind === 'person';
    const named = new Set(namedIn(said.text, await present(tx, talk.members)).map((n) => n.id));
    if (!byPerson) {
      if (!named.size) return;
      const { rows } = await tx.query<{ n: number }>(
        `select count(*)::int as n from runs where case_id = $1 and created_at > coalesce(
           (select max(at) from messages where case_id = $1 and actor ->> 'kind' = 'person'),
           '-infinity')`,
        [talk.id],
      );
      if (rows[0]!.n >= CALLS) return;
    }
    const there = new Map((await agents(tx)).map((a) => [a.id, a]));
    for (const { id, follows } of talk.members) {
      const to = there.get(id);
      const must = talk.agent === id || named.has(id);
      if (!to || id === said.actor.id || !(must || (byPerson && follows === 'all'))) continue;
      // Several messages in a row make one reading.
      const waiting = await tx.query(
        `update runs set must = must or $3
         where case_id = $1 and agent_id = $2 and state = 'ready' and note is null`,
        [talk.id, id, must],
      );
      if (waiting.rowCount) continue;
      await tx.query(
        `insert into runs (space_id, case_id, agent_id, owner, state, must, key)
         values (kete_space(), $1, $2, $3, 'ready', $4, $5)`,
        [talk.id, id, to.owner, must, `talk|${said.id}|${id}`],
      );
    }
  }
  /** It read, and has nothing to add. */
  async function silent(tx: Scoped, now: Current): Promise<void> {
    await tx.query(
      `update runs set state = 'skipped', ended_at = now(), token_hash = null where id = $1`,
      [now.run.id],
    );
    await moved(tx, now.run.case);
  }

  // ---- runs, seen from a machine

  const runById = async (tx: Scoped, id: string) => {
    const { rows } = await tx.query<Run>(`select ${RUN} from runs where id = $1`, [id]);
    if (!rows[0]) throw new KeteError('run_unknown', 404);
    return rows[0];
  };

  /**
   * Gives the oldest run that this place of this person may take, with a token good for it alone. An
   * agent tied to a place or a program is left to them. Called across the person's spaces, so it runs
   * in the system scope and names the space.
   */
  async function claim(
    tx: Scoped,
    owner: string,
    at: { place?: string; programs?: string[] } = {},
  ): Promise<{ run: Run; space: string; token: string } | null> {
    const token = randomBytes(32).toString('base64url');
    const { rows } = await tx
      .query<Run & { space: string }>(
        `update runs set state = 'running', attempts = attempts + 1, started_at = now(), not_before = null,
         token_hash = $2, lease_until = now() + make_interval(mins => $3)
       where id = (
         select r.id from runs r join agents a on a.id = r.agent_id
         where r.owner = $1 and r.state = 'ready'
           and coalesce(a.definition #>> '{thinks,place}', $4) is not distinct from $4
           and (a.definition #>> '{thinks,program}' is null
             or a.definition #>> '{thinks,program}' = any($5::text[]))
           and (r.not_before is null or r.not_before <= now())
           -- One at a time in a case: each sees what the previous one did.
           and not exists (select 1 from runs o where o.case_id = r.case_id and o.state = 'running')
         order by r.must desc, r.position limit 1 for update of r skip locked)
       returning ${RUN}, space_id as space`,
        [owner, hash(token), LEASE_MINUTES, at.place ?? null, at.programs ?? []],
      )
      .catch((error: { constraint?: string }) => {
        // Another machine took a run of the same case at the same moment: ask again.
        if (error.constraint === 'runs_alone') throw new KeteError('busy', 409);
        throw error;
      });
    if (!rows[0]) return null;
    const { space, ...run } = rows[0];
    await signal(tx, { kind: 'case.moved', case: run.case });
    return { run, space, token };
  }

  /** Whose run a token opens, whatever the space: the first step of every call from a machine. */
  async function byToken(tx: Scoped, token: string): Promise<{ run: string; space: string }> {
    const { rows } = await tx.query<{ run: string; space: string }>(
      `select id as run, space_id as space from runs where token_hash = $1 and state = 'running'`,
      [hash(token)],
    );
    // The reason is the same for a wrong token and for work taken back: stop here.
    if (!rows[0]) throw new KeteError('run_over', 410);
    return rows[0];
  }

  /** A running run, its case held, its lease renewed. */
  async function current(tx: Scoped, id: string) {
    const first = await runById(tx, id);
    const held = await lockCase(tx, first.case);
    const { rows } = await tx.query<Run>(
      `update runs set lease_until = now() + make_interval(mins => $2)
       where id = $1 and state = 'running' returning ${RUN}`,
      [id, LEASE_MINUTES],
    );
    const run = rows[0];
    if (!run) throw new KeteError('run_over', 410);
    return {
      run,
      case: held,
      agent: await agent(tx, run.agent!),
      attribution: run.attribution
        ? await definitionOf(tx, run.attribution, run.attributionVersion!)
        : null,
      teams: await teamsOf(tx, run.agent!),
      colleagues: await agents(tx),
      /** In a talk: who is there. */
      present: await present(tx, held.members),
    };
  }
  type Current = Awaited<ReturnType<typeof current>>;

  /** The agent's result: checked, then published or shown to a person. */
  async function deliver(tx: Scoped, now: Current, raw: Record<string, unknown>) {
    const { run, attribution } = now;
    if (!attribution) throw new KeteError('no_result_expected', 409);
    const { result } = attribution;
    const problems = await problemsOf(tx, now.agent, result.fields, raw);
    if ('problems' in problems) {
      const { rows } = await tx.query<Run>(
        `update runs set refusals = refusals + 1 where id = $1 returning ${RUN}`,
        [run.id],
      );
      const last = rows[0]!.refusals >= PASSES;
      if (last) {
        await trouble(tx, rows[0]!, 'result_refused', JSON.stringify(problems.problems));
        await moved(tx, run.case);
      }
      return { accepted: false as const, problems: problems.problems, last };
    }
    const { values } = problems;
    if (result.review) {
      await tx.query(
        `update runs set state = 'asked', ended_at = now(), token_hash = null where id = $1`,
        [run.id],
      );
      await ask(tx, {
        case: run.case,
        run: run.id,
        kind: 'result',
        person: run.owner!,
        body: { title: attribution.name, fields: result.fields, values },
      });
      await moved(tx, run.case);
      return { accepted: true as const, review: true };
    }
    await tx.query(
      `update runs set state = 'done', ended_at = now(), token_hash = null where id = $1`,
      [run.id],
    );
    const by: Actor = { kind: 'agent', id: run.agent! };
    await publish(tx, { case: run.case, name: result.fact, values, by, run: run.id });
    return { accepted: true as const, review: false };
  }

  async function problemsOf(
    tx: Scoped,
    of: Agent,
    fields: z.output<typeof Fields>,
    raw: Record<string, unknown>,
  ): Promise<{ values: Values } | { problems: ValueProblem[] }> {
    const { values, problems } = applyValues(fields, {}, raw, true);
    for (const f of fields)
      if (f.kind === 'link' && values[f.key] !== undefined)
        for (const id of [values[f.key]].flat() as string[]) {
          const found = await base.get(tx, of.definition.access, id).catch(() => null);
          if (found?.model !== f.model)
            problems.push({ code: 'bad_value', key: f.key, expected: 'id of an existing record' });
        }
    return problems.length ? { problems } : { values };
  }

  /** Acts outside, or asks to: the gate. The agent never decides of it. */
  async function act(tx: Scoped, now: Current, name: string, raw: Record<string, unknown>) {
    const kind = kinds.get(name);
    const right = kind
      ? rightOf(name, now.agent.definition, now.attribution ?? undefined)
      : 'never';
    if (!kind || right === 'never') throw new KeteError('not_allowed', 403);
    const input = checked(kind.fields, raw);
    const reason = createHash('sha256')
      .update(json(sorted(input)))
      .digest('hex')
      .slice(0, 24);
    // Doing the same thing again for the same reason is one act, even in another pass.
    const cause = now.run.attribution
      ? wakeKey(now.run.attribution, now.run.woken)
      : `talk|${now.run.id}`;
    const { rows } = await tx.query<Action & { fresh: boolean }>(
      `insert into actions (space_id, case_id, run_id, name, input, key, state)
       values (kete_space(), $1, $2, $3, $4, $5, $6)
       on conflict (space_id, key) do nothing returning ${ACTION}`,
      [
        now.run.case,
        now.run.id,
        name,
        json(input),
        hash([now.run.case, name, cause, reason].join('|')),
        right === 'alone' ? 'ready' : 'asked',
      ],
    );
    const action = rows[0];
    if (!action) return { state: 'already' as const };
    if (right === 'alone') await signal(tx, { kind: 'action.ready', action: action.id });
    else
      await ask(tx, {
        case: now.run.case,
        run: now.run.id,
        action: action.id,
        kind: 'action',
        person: now.run.owner!,
        body: { title: kind.title, action: name, fields: kind.fields, values: input },
      });
    await moved(tx, now.run.case);
    return { state: right === 'alone' ? ('going' as const) : ('asked' as const) };
  }

  const lastPerson = async (tx: Scoped, talk: string) =>
    (
      await tx.query<{ id: string }>(
        `select actor ->> 'id' as id from messages
         where case_id = $1 and actor ->> 'kind' = 'person' order by position desc limit 1`,
        [talk],
      )
    ).rows[0]?.id;
  /** Stops and waits for a person's word. The work resumes in a new pass, with the answer. */
  async function question(tx: Scoped, now: Current, title: string, options: string[] = []) {
    await tx.query(
      `update runs set state = 'asked', ended_at = now(), token_hash = null where id = $1`,
      [now.run.id],
    );
    // In a talk, whoever spoke last knows what it is about.
    const spoke = now.case.kind === 'talk' && (await lastPerson(tx, now.run.case));
    await ask(tx, {
      case: now.run.case,
      run: now.run.id,
      kind: 'question',
      person: spoke || now.run.owner!,
      body: { title: title.trim().slice(0, 1000), options: options.slice(0, 6) },
    });
    await moved(tx, now.run.case);
  }

  /** Shows a person the change an agent proposed in the base. */
  async function showChange(tx: Scoped, now: Current, change: Change) {
    if (change.state !== 'proposed') return;
    const before = await tx.query('select 1 from requests where change_id = $1', [change.id]);
    if (before.rowCount) return;
    await ask(tx, {
      case: now.run.case,
      run: now.run.id,
      change: change.id,
      kind: 'change',
      person: now.run.owner!,
      body: { title: change.reason, effects: change.effects },
    });
  }

  /** The agent stopped. Whatever it said is kept; without its result, it is tried again. */
  async function finish(
    tx: Scoped,
    id: string,
    end: { how: 'done' | 'limit' | 'error'; said?: string; until?: Date; problem?: string },
  ): Promise<void> {
    const first = await runById(tx, id);
    await lockCase(tx, first.case);
    const run = await runById(tx, id);
    const by: Actor = { kind: 'agent', id: run.agent! };
    if (end.said?.trim() && run.state !== 'dropped' && run.state !== 'skipped')
      await say(tx, { case: run.case, actor: by, text: end.said, run: id });
    if (run.state !== 'running') return;
    if (end.how === 'limit') {
      const until = end.until ?? new Date(Date.now() + 60 * 60_000);
      await tx.query(
        `update runs set state = 'ready', attempts = greatest(attempts - 1, 0), not_before = $2,
           problem = 'limit', token_hash = null, lease_until = null where id = $1`,
        [id, until],
      );
      await signal(tx, { kind: 'run.limited', case: run.case, owner: run.owner!, until });
    } else if (end.how === 'done' && !run.attribution)
      await tx.query(
        `update runs set state = 'done', ended_at = now(), token_hash = null where id = $1`,
        [id],
      );
    else await failed(tx, run, end.how === 'done' ? 'no_result' : 'agent_error', end.problem);
    await moved(tx, run.case);
  }
  async function failed(tx: Scoped, run: Run, problem: string, detail?: string) {
    if (run.attempts >= PASSES) return trouble(tx, run, problem, detail);
    await tx.query(
      `update runs set state = 'ready', problem = $2, token_hash = null, lease_until = null,
         not_before = now() + make_interval(secs => 20 * attempts) where id = $1`,
      [run.id, problem],
    );
  }

  // ---- outside actions, seen from the application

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
    if (end.state === 'done')
      await publish(tx, {
        case: action.case,
        name: `${action.name}_done`,
        values: { ...action.input, ...end.result },
        by: { kind: 'system', id: action.name },
        once: `action:${id}`,
      });
    else
      await ask(tx, {
        case: action.case,
        action: id,
        kind: 'trouble',
        person: run.owner!,
        body: {
          title: kinds.get(action.name)?.title ?? action.name,
          problem: end.state === 'unsure' ? 'action_unsure' : 'action_failed',
          detail: end.problem ?? '',
          values: action.input,
        },
      });
    await moved(tx, action.case);
  }

  /**
   * Puts back in order what time or a stop left hanging, in every space (system scope). Returns when
   * to come back, or null when nothing is due: the application sets one timer, nothing polls.
   */
  async function tidy(
    tx: Scoped,
    { starting = false } = {},
  ): Promise<{
    lost: { space: string; run: string }[];
    unsure: { space: string; action: string }[];
    ready: string[];
    next: Date | null;
  }> {
    const lost = await tx.query<{ space: string; run: string }>(
      `select space_id as space, id as run from runs where state = 'running' and lease_until <= now()`,
    );
    const unsure = starting
      ? await tx.query<{ space: string; action: string }>(
          `select space_id as space, id as action from actions where state = 'doing'`,
        )
      : { rows: [] };
    const ready = await tx.query<{ owner: string }>(
      `select distinct owner from runs where state = 'ready' and owner is not null
         and (not_before is null or not_before <= now())`,
    );
    const next = await tx.query<{ at: Date | null }>(
      `select least(
         (select min(lease_until) from runs where state = 'running' and lease_until > now()),
         (select min(not_before) from runs where state = 'ready' and not_before > now())) as at`,
    );
    return {
      lost: lost.rows,
      unsure: unsure.rows,
      ready: ready.rows.map((r) => r.owner),
      next: next.rows[0]!.at,
    };
  }
  /** Takes a run back from a machine that went silent. */
  async function lose(tx: Scoped, id: string): Promise<void> {
    const first = await runById(tx, id);
    await lockCase(tx, first.case);
    const { rows } = await tx.query<Run>(
      `select ${RUN} from runs where id = $1 and state = 'running' and lease_until <= now()`,
      [id],
    );
    if (!rows[0]) return;
    await failed(tx, rows[0], 'machine_silent');
    await moved(tx, first.case);
  }

  // ---- reading

  async function cases(
    tx: Scoped,
    {
      state,
      kind,
      agents: of,
      member,
      pair,
      before,
      limit = 50,
    }: {
      state?: string;
      kind?: string;
      /** Only what one of these talked about or worked on. */
      agents?: string[];
      /** Only talks this one is in. */
      member?: string;
      /** The talk of these two people. */
      pair?: [string, string];
      before?: string;
      limit?: number;
    } = {},
  ): Promise<Listed[]> {
    const { rows } = await tx.query<Listed>(
      `select ${CASE},
         (select count(*)::int from requests q where q.case_id = cases.id and q.state = 'open') as waiting,
         (select count(*)::int from runs r where r.case_id = cases.id and r.state in ('ready', 'running')) as working,
         (select count(*)::int from messages m join talk_members t on t.case_id = m.case_id
          where m.case_id = cases.id and t.id = kete_viewer() and m.position > t.seen) as unread,
         (select jsonb_build_object('actor', m.actor, 'text', left(m.text, 200)) from messages m
          where m.case_id = cases.id order by m.position desc limit 1) as last
       from cases where ($1::text is null or state = $1) and ($2::text is null or kind = $2)
         and ($3::timestamptz is null or moved_at < $3)
         and ($5::uuid[] is null or agent_id = any($5)
           or exists (select 1 from runs r where r.case_id = cases.id and r.agent_id = any($5)))
         and ($6::text is null
           or exists (select 1 from talk_members t where t.case_id = cases.id and t.id = $6))
         and ($7::text is null or pair = $7)
       order by moved_at desc, id limit $4`,
      [
        state ?? null,
        kind ?? null,
        before ?? null,
        Math.min(Math.max(limit, 1), 200),
        of ?? null,
        member ?? null,
        pair ? pairOf(...pair) : null,
      ],
    );
    return rows;
  }
  const titles = async (tx: Scoped, ids: string[]) =>
    (await tx.query<Case>(`select ${CASE} from cases where id = any($1::uuid[])`, [ids])).rows;
  /** The messages that carry an address of the web, the newest first. */
  async function linked(
    tx: Scoped,
    {
      by,
      text,
      before,
      limit = 48,
    }: { by?: string[]; text?: string; before?: string; limit?: number } = {},
  ): Promise<(Message & { caseTitle: string; caseKind: Case['kind'] })[]> {
    const { rows } = await tx.query<Message & { caseTitle: string; caseKind: Case['kind'] }>(
      `select m.id, m.case_id as "case", m.actor, m.text, m.run_id as run,
         m.position::float8 as position, m.at, c.title as "caseTitle", c.kind as "caseKind"
       from messages m join cases c on c.id = m.case_id
       where m.text ~* 'https?://' and ($1::text[] is null or m.actor ->> 'id' = any($1))
         and ($2::text is null or strpos(kete_fold(m.text), kete_fold($2)) > 0)
         and ($3::timestamptz is null or m.at < $3)
       order by m.at desc, m.id limit $4`,
      [by ?? null, text?.trim() || null, before ?? null, Math.min(Math.max(limit, 1), 100)],
    );
    return rows;
  }
  /** The last facts of every case, the newest first. */
  async function recent(tx: Scoped, limit = 20): Promise<(Fact & { caseTitle: string })[]> {
    const { rows } = await tx.query<Fact & { caseTitle: string }>(
      `select ${FACT}, (select title from cases c where c.id = facts.case_id) as "caseTitle"
       from facts order by at desc, id limit $1`,
      [Math.min(Math.max(limit, 1), 100)],
    );
    return rows;
  }
  /** What each agent has in hand now. One that is not here has nothing. */
  async function busy(tx: Scoped): Promise<{ agent: string; running: number; ready: number }[]> {
    const { rows } = await tx.query<{ agent: string; running: number; ready: number }>(
      `select agent_id as agent, count(*) filter (where state = 'running')::int as running,
         count(*) filter (where state = 'ready')::int as ready
       from runs where state in ('ready', 'running') and agent_id is not null group by agent_id`,
    );
    return rows;
  }
  /** Everything about one case, in the order it happened. */
  async function story(tx: Scoped, id: string) {
    const found = await tx.query<Case & { plan: Record<string, number> }>(
      `select ${CASE}, plan from cases where id = $1`,
      [id],
    );
    if (!found.rows[0]) throw new KeteError('case_unknown', 404);
    const { plan, ...held } = found.rows[0];
    const said = await tx.query<Message>(
      `select ${MESSAGE} from messages where case_id = $1 order by position desc limit 500`,
      [id],
    );
    const acted = await tx.query<Action>(
      `select ${ACTION} from actions where case_id = $1 order by at`,
      [id],
    );
    const all = { facts: await facts(tx, id), runs: await runs(tx, id) };
    const state = standing(all.facts, all.runs);
    const names = new Map<string, string>();
    for (const [a, v] of Object.entries(plan)) names.set(a, (await definitionOf(tx, a, v)).name);
    return {
      case: held,
      facts: all.facts,
      runs: all.runs.map((r) => ({
        ...r,
        name: r.attribution ? (names.get(r.attribution) ?? '') : '',
        standing: r.attribution ? state.get(r.id)! : 'fresh',
      })),
      messages: said.rows.reverse(),
      actions: acted.rows,
      requests: (await requests(tx, { case: id })).reverse(),
      ownPlan: isDeepStrictEqual(plan, await presentPlan(tx)),
    };
  }

  return {
    actions: [...kinds.values()],
    agents,
    agent,
    saveAgent,
    removeAgent,
    teams,
    saveTeam,
    removeTeam,
    leaveTeams,
    attributions,
    saveAttribution,
    removeAttribution,
    openCase,
    open,
    setMembers: (tx: Scoped, id: string, members: unknown) =>
      inTalk(tx, id, () => setMembers(tx, id, members)),
    setFollows: (tx: Scoped, id: string, who: string, follows: TalkMember['follows']) =>
      inTalk(tx, id, () => setFollows(tx, id, who, follows)),
    leaveTalk: (tx: Scoped, id: string, who: string) =>
      inTalk(tx, id, () => leaveTalk(tx, id, who)),
    membersOf,
    present,
    seen,
    silent,
    setCase,
    replan,
    publish,
    say,
    requests,
    request,
    answer,
    claim,
    byToken,
    current,
    deliver,
    act,
    question,
    showChange,
    finish,
    begin,
    ended,
    tidy,
    lose,
    cases,
    titles,
    linked,
    recent,
    busy,
    story,
  };
}
export type Work = ReturnType<typeof createWork>;
export type Current = Awaited<ReturnType<Work['current']>>;

const sorted = (values: Values) =>
  Object.fromEntries(Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1)));

function checked(fields: z.output<typeof Fields>, raw: Record<string, unknown>): Values {
  const { values, problems } = applyValues(fields, {}, raw, true);
  if (problems.length) throw new KeteError('bad_values', 422, { problems });
  return values;
}
