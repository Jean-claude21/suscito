// What is said, and which agents hear it.
import { reachOf } from '@kete/base';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import {
  join,
  lastPerson,
  markSeen,
  membersOf,
  type Named,
  namedIn,
  openTalk,
  recordTalk,
  type TalkMember,
  teamTalk,
  type Who,
} from './talks.ts';
import type { Piece } from '@kete/pieces';
import { looked } from './briefings.ts';
import type { Current } from './passes.ts';
import { ownAccess } from './reach.ts';
import type { Holders } from './holders.ts';
import type { Matters } from './matters.ts';
import {
  type Agent,
  type Case,
  type Message,
  CALLS,
  CASE,
  MESSAGE,
  json,
  type Kit,
} from './model.ts';

export function createWords({
  base,
  signal,
  limits,
  people,
  peopleNames,
  agents,
  agent,
  lockCase,
  moved,
}: Kit & Holders & Matters) {
  /** A talk between people and agents, or the one of a team or of a record. Only those who are in it see it. */
  async function open(
    tx: Scoped,
    input: { by: Actor } & (
      | { team: string }
      | { record: string }
      | { with: Who[]; title?: string | undefined; group?: boolean | undefined }
    ),
  ): Promise<Case> {
    const id =
      'team' in input
        ? await teamTalk(tx, input.team, input.by)
        : 'record' in input
          ? await recordTalk(tx, input.record, input.by)
          : await openTalk(tx, input);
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
  /** Whether an agent may read the record a talk is about. A talk about none is no question. */
  async function mayKnow(tx: Scoped, talk: Pick<Case, 'record'>, to: Agent) {
    if (!talk.record) return true;
    return base.get(tx, await ownAccess({ limits }, tx, to), talk.record).then(
      () => true,
      () => false,
    );
  }
  /** On a record, whoever writes is in the talk, and whoever is named: nobody is invited first. */
  async function gather(tx: Scoped, talk: Case, said: { actor: Actor; text: string }) {
    const all = await agents(tx);
    const here: Named[] = [
      ...((await people?.(tx)) ?? []).map((p) => ({ kind: 'person' as const, ...p })),
      ...all.map((a) => ({ kind: 'agent' as const, id: a.id, name: a.definition.name })),
    ];
    const come: Who[] = [];
    for (const { kind, id } of namedIn(said.text, here)) {
      const agent = all.find((a) => a.id === id);
      if (!agent || (await mayKnow(tx, talk, agent))) come.push({ kind, id });
    }
    const { kind, id } = said.actor;
    await join(tx, talk.id, [...(kind === 'system' ? [] : [{ kind, id }]), ...come]);
    return membersOf(tx, talk.id);
  }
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
      /** Something to look at, already checked. */
      piece?: Piece;
      /** The program that wrote it in the name of this person. */
      through?: string;
    },
  ): Promise<Message> {
    if (!input.text.trim() && !input.bare && !input.piece) throw new KeteError('empty_message');
    const held = await lockCase(tx, input.case);
    const { rows } = await tx.query<Message>(
      `insert into messages (space_id, case_id, actor, text, run_id, piece, through)
       values (kete_space(), $1, $2, $3, $4, $5, $6) returning ${MESSAGE}`,
      [
        held.id,
        json(input.actor),
        input.text.trim().slice(0, 40_000),
        input.run ?? null,
        input.piece ? json(input.piece) : null,
        input.through ?? null,
      ],
    );
    if (held.kind === 'talk') {
      if (held.record) held.members = await gather(tx, held, input);
      await markSeen(tx, held.id, input.actor.id);
      await call(tx, held, rows[0]!);
      // What an agent says is told once it is done: it may say several things.
      if (input.actor.kind === 'person') await toPeople(tx, held, rows[0]!);
    }
    await moved(tx, held.id);
    return rows[0]!;
  }
  /** Tells the application to whom it is said, among the people. */
  async function toPeople(tx: Scoped, talk: Case, said: Pick<Message, 'actor' | 'text'>) {
    const people = talk.members.filter((m) => m.kind === 'person' && m.id !== said.actor.id);
    if (!people.length) return;
    const alone = talk.members.length === 2;
    const named = alone ? [] : namedIn(said.text, await present(tx, talk.members));
    const to = people.map((p) => p.id).filter((id) => alone || named.some((n) => n.id === id));
    if (to.length)
      await signal(tx, { kind: 'said', case: talk.id, by: said.actor, text: said.text, to });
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
    const asker = byPerson ? said.actor.id : ((await lastPerson(tx, talk.id)) ?? null);
    const there = new Map((await agents(tx)).map((a) => [a.id, a]));
    for (const { id, follows } of talk.members) {
      const to = there.get(id);
      const must = talk.agent === id || named.has(id);
      if (!to || id === said.actor.id || !(must || (byPerson && follows === 'all'))) continue;
      if (!(await mayKnow(tx, talk, to))) continue;
      // Several messages in a row make one reading, unless those who ask do not see the same.
      const waiting = await tx.query(
        `update runs set must = must or $3, asker = case when must then asker else $4 end
         where case_id = $1 and agent_id = $2 and state = 'ready' and note is null and back is null
           and briefing_id is null and (asker is null or asker = any($5))`,
        [talk.id, id, must, asker, await alike(tx, talk, asker)],
      );
      if (waiting.rowCount) continue;
      await tx.query(
        `insert into runs (space_id, case_id, agent_id, owner, state, must, key, asker)
         values (kete_space(), $1, $2, $3, 'ready', $4, $5, $6)`,
        [talk.id, id, to.owner, must, `talk|${said.id}|${id}`, asker],
      );
    }
  }
  /** Those of the talk who see exactly what this one sees. */
  async function alike(tx: Scoped, { members }: Case, one: string | null): Promise<string[]> {
    if (!one) return [];
    const ids = members.flatMap((m) => (m.kind === 'person' ? [m.id] : []));
    const far = await limits(tx, [...new Set([one, ...ids])]);
    const say = (id: string) => {
      const access = far.get(id)?.access;
      return access ? `${access.level} ${reachOf({ ...access, me: undefined })}` : '';
    };
    // Their own records are never those of another.
    const own = far.get(one)?.access;
    if (own && (own.rest?.own || Object.values(own.models ?? {}).some((m) => m.own))) return [one];
    return ids.filter((id) => say(id) === say(one)).concat(one);
  }
  /** It read, and has nothing to add. */
  async function silent(tx: Scoped, now: Current): Promise<void> {
    await tx.query(
      `update runs set state = 'skipped', ended_at = now(), token_hash = null where id = $1`,
      [now.run.id],
    );
    if (now.run.briefing) await looked(tx, now.run);
    await moved(tx, now.run.case);
  }

  return { open, inTalk, seen, present, say, toPeople, silent };
}
export type Words = ReturnType<typeof createWords>;
