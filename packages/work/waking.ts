// Which agents a message wakes: those it names, else the one that was given what answers it.
import { reachOf } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import type { Holders } from './holders.ts';
import type { Matters } from './matters.ts';
import { type Agent, type Case, json, type Kit, type Message, CALLS, MESSAGE } from './model.ts';
import { projects } from './projects.ts';
import { ownAccess } from './reach.ts';
import type { Because, Given, Picked, Reading, Verdict } from './sorting.ts';
import { lastPerson, type Named, namedIn, type TalkMember } from './talks.ts';
import { skills } from './skills.ts';
import { teams } from './teams.ts';
import { lastAgentIn } from './threads.ts';

/**
 * Why an agent was called: what it was given, or that it is the one of the group, a choice, the thread
 * it answered in, or the end of the vote it asked for.
 */
export type Called = Because | { kind: 'group' | 'chosen' | 'thread' | 'vote' };
/** What an agent is called for. */
type Cause = Pick<Message, 'id' | 'actor' | 'thread'>;
/** What became of a message that names no one. */
export interface Route {
  /** `choose` and `elsewhere` wait for a person; in `quiet`, nobody was called. */
  state: 'reading' | 'called' | 'choose' | 'elsewhere' | 'quiet';
  who: Picked[];
}
/** The messages read in a day, for one organisation. Beyond, the agent of the group receives them. */
const READINGS = 2000;
/** What is told of the conversation before the message. */
const BEFORE = 6;
const CANDIDATES = 40;
const LESSONS = 8;
/** Calls every agent there, in the languages of the application. */
const ALL = /(?<![\p{L}\p{N}])@(équipe|equipe|team)(?![\p{L}\p{N}])/iu;
export const callsAll = (text: string) => ALL.test(text);

export function createWaking({
  base,
  limits,
  peopleNames,
  signal,
  agents,
  agent,
  attributions,
  lockCase,
  moved,
  reads,
}: Kit & Holders & Matters) {
  /** Those who are in a talk, by name. One who left the company is not called any more. */
  async function present(tx: Scoped, members: Pick<TalkMember, 'kind' | 'id'>[]): Promise<Named[]> {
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
  /** The agent of the group: chosen, else whoever leads the team, else the first that came. */
  async function leadOf(tx: Scoped, talk: Case): Promise<string | null> {
    if (talk.lead === 'none') return null;
    const there = new Set((await agents(tx)).map((a) => a.id));
    const mine = talk.members.flatMap((m) => (there.has(m.id) ? [m.id] : []));
    if (talk.lead && mine.includes(talk.lead)) return talk.lead;
    const team = talk.team && (await teams(tx)).find((g) => g.id === talk.team);
    const leader = (team && team.definition.lead) || '';
    return mine.includes(leader) ? leader : (mine[0] ?? null);
  }

  /**
   * Tells the agents of a talk. Alone with a person, or named, an agent answers, and no other wakes.
   * Without a name, one is looked for. What an agent says calls only those it names, and not for ever.
   */
  async function call(tx: Scoped, talk: Case, said: Message): Promise<void> {
    // An announcement is for people to read.
    if (talk.channel === 'news') return;
    if (talk.agent) {
      if ((await agent(tx, talk.agent)).gone) throw new KeteError('agent_unknown', 404);
      return wake(tx, talk, said, talk.agent, { must: true });
    }
    const named = namedIn(said.text, await present(tx, talk.members));
    if (said.actor.kind !== 'person') {
      if (!named.length) return;
      const { rows } = await tx.query<{ n: number }>(
        `select count(*)::int as n from runs where case_id = $1 and created_at > coalesce(
           (select max(at) from messages where case_id = $1 and actor ->> 'kind' = 'person'),
           '-infinity')`,
        [talk.id],
      );
      if (rows[0]!.n >= CALLS) return;
    }
    const all = said.actor.kind === 'person' && callsAll(said.text);
    if (all || named.length) {
      for (const { id } of all ? talk.members : named)
        await wake(tx, talk, said, id, { must: true });
      return;
    }
    const goesOn = said.thread && (await lastAgentIn(tx, said.thread, said.position));
    if (goesOn && (await agents(tx)).some((a) => a.id === goesOn))
      return wake(tx, talk, said, goesOn, { must: false, because: { kind: 'thread' } });
    const lead = await leadOf(tx, talk);
    if (!lead) return;
    // A file alone says nothing to sort by.
    if (!reads || !said.text || (await readToday(tx)) >= READINGS)
      return wake(tx, talk, said, lead, { must: false, because: { kind: 'group' } });
    await routed(tx, said.id, { state: 'reading', who: [] });
    await signal(tx, { kind: 'to_route', message: said.id });
  }
  const readToday = async (tx: Scoped) =>
    (
      await tx.query<{ n: number }>(
        `select count(*)::int as n from messages
         where space_id = kete_space() and route is not null and at > now() - interval '1 day'`,
      )
    ).rows[0]!.n;
  const routed = (tx: Scoped, message: string, route: Route) =>
    tx.query('update messages set route = $2 where id = $1', [message, json(route)]);

  /** Calls one agent for what was said. One that cannot see what it is about is never called. */
  async function wake(
    tx: Scoped,
    talk: Case,
    said: Cause,
    id: string,
    { must, because = null }: { must: boolean; because?: Called | null },
  ): Promise<void> {
    const to = (await agents(tx)).find((a) => a.id === id);
    if (!to || id === said.actor.id || !(await mayKnow(tx, talk, to))) return;
    const asker =
      said.actor.kind === 'person'
        ? said.actor.id
        : ((await lastPerson(tx, talk.id, said.thread)) ?? null);
    // Several messages in a row make one reading, unless those who ask do not see the same.
    const waiting = await tx.query(
      `update runs set must = must or $3, asker = case when must then asker else $4 end,
         because = coalesce($6, because)
       where case_id = $1 and agent_id = $2 and state = 'ready' and note is null and back is null
         and briefing_id is null and (asker is null or asker = any($5))
         and thread is not distinct from $7`,
      [
        talk.id,
        id,
        must,
        asker,
        await alike(tx, talk, asker),
        because && json(because),
        said.thread,
      ],
    );
    if (waiting.rowCount) return;
    await tx.query(
      `insert into runs (space_id, case_id, agent_id, owner, state, must, key, asker, because, thread)
       values (kete_space(), $1, $2, $3, 'ready', $4, $5, $6, $7, $8)
       on conflict (case_id, key) do nothing`,
      [
        talk.id,
        id,
        to.owner,
        must,
        `talk|${said.id}|${id}`,
        asker,
        because && json(because),
        said.thread,
      ],
    );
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

  /** What each agent was given that lets it answer. */
  async function givenTo(tx: Scoped): Promise<Map<string, Given[]>> {
    const held = (await attributions(tx)).filter((a) => a.enabled);
    const groups = await teams(tx);
    const known = new Map((await skills(tx)).map((s) => [s.id, s]));
    const going = (await projects(tx)).filter((p) => !p.definition.ended);
    const { rows: lessons } = await tx.query<{ agent: string; text: string }>(
      `select agent_id as agent, text from lessons where state = 'kept' and agent_id is not null
       order by position desc`,
    );
    return new Map(
      (await agents(tx)).map(({ id, definition: d }): [string, Given[]] => [
        id,
        [
          ...(d.role ? [{ kind: 'job' as const, name: d.role }] : []),
          ...groups.flatMap(({ definition: g }) =>
            g.roles
              .filter((r) => r.who === id)
              .map((r) => ({ kind: 'role' as const, name: r.name, of: g.name, about: r.does })),
          ),
          ...held
            .filter((a) => a.definition.holder.id === id)
            .map(({ definition: a }) => ({
              kind: 'attribution' as const,
              name: a.name,
              about: a.purpose,
            })),
          ...d.skills.flatMap((s) => {
            const own = known.get(s);
            return own
              ? [{ kind: 'skill' as const, name: own.name, about: own.about || own.start }]
              : [];
          }),
          ...going.flatMap(({ definition: p }) =>
            p.members
              .filter((m) => m.id === id && m.part)
              .map((m) => ({ kind: 'project' as const, name: m.part, of: p.name })),
          ),
          ...lessons
            .filter((l) => l.agent === id)
            .slice(0, LESSONS)
            .map((l) => ({ kind: 'lesson' as const, name: l.text })),
        ],
      ]),
    );
  }

  /** The message, still to be sorted. */
  async function unread(tx: Scoped, id: string) {
    const { rows } = await tx.query<Message>(`select ${MESSAGE} from messages where id = $1`, [id]);
    return rows[0]?.route?.state === 'reading' ? rows[0] : undefined;
  }
  /** What a reader needs to say to whom a message goes. Nothing when that is settled. */
  async function reading(tx: Scoped, id: string): Promise<Reading | null> {
    const said = await unread(tx, id);
    if (!said) return null;
    const talk = await lockCase(tx, said.case);
    const { rows } = await tx.query<Pick<Message, 'actor' | 'text'>>(
      `select actor, text from messages where case_id = $1 and position < $2 and text <> ''
         and (thread is not distinct from $3 or id = $3) order by position desc limit ${BEFORE}`,
      [talk.id, said.position, said.thread],
    );
    const before = rows.reverse();
    const spoke = before.flatMap(({ actor }) =>
      actor.kind === 'system' ? [] : [{ kind: actor.kind, id: actor.id }],
    );
    const author = { kind: 'person' as const, id: said.actor.id };
    const names = new Map(
      (await present(tx, [...talk.members, ...spoke, author])).map((n) => [n.id, n.name]),
    );
    const given = await givenTo(tx);
    const candidates = [];
    for (const a of await agents(tx)) {
      // One called from elsewhere that has just answered goes on.
      const here = [...talk.members, ...spoke].some((m) => m.id === a.id);
      if (await mayKnow(tx, talk, a))
        candidates.push({ id: a.id, name: a.definition.name, here, given: given.get(a.id)! });
    }
    return {
      by: names.get(said.actor.id) ?? '',
      text: said.text,
      before: before.map((m) => ({ by: names.get(m.actor.id) ?? '', text: m.text })),
      people: talk.members.flatMap((m) =>
        m.kind === 'person' && names.has(m.id) ? [names.get(m.id)!] : [],
      ),
      candidates: candidates.sort((a, b) => +b.here - +a.here).slice(0, CANDIDATES),
    };
  }
  /** Calls whoever was found. Without a verdict, the agent of the group reads it, and may stay silent. */
  async function route(tx: Scoped, id: string, verdict: Verdict | null): Promise<void> {
    const first = await unread(tx, id);
    if (!first) return;
    const talk = await lockCase(tx, first.case);
    const said = await unread(tx, id);
    if (!said) return;
    const there = new Set((await agents(tx)).map((a) => a.id));
    const who = verdict && 'who' in verdict ? verdict.who.filter((w) => there.has(w.id)) : [];
    if (verdict?.to === 'no one') await routed(tx, id, { state: 'quiet', who: [] });
    else if (verdict?.to === 'elsewhere' && who.length)
      await routed(tx, id, { state: 'elsewhere', who });
    else if (who.length > 1) await routed(tx, id, { state: 'choose', who });
    else if (who[0]) {
      await routed(tx, id, { state: 'called', who });
      await wake(tx, talk, said, who[0].id, { must: true, because: who[0].because });
    } else {
      const lead = await leadOf(tx, talk);
      await routed(tx, id, { state: lead ? 'called' : 'quiet', who: [] });
      if (lead) await wake(tx, talk, said, lead, { must: !!verdict, because: { kind: 'group' } });
    }
    await moved(tx, talk.id);
  }
  /** A person says who answers, once: one of those shown, or the agent of the group. */
  async function choose(tx: Scoped, at: { case: string; message: string; agent: string }) {
    const talk = await lockCase(tx, at.case);
    const { rows } = await tx.query<Message>(
      `select ${MESSAGE} from messages where id = $1 and case_id = $2`,
      [at.message, talk.id],
    );
    const said = rows[0];
    if (!said?.route) throw new KeteError('not_found', 404);
    if (!['choose', 'elsewhere', 'quiet'].includes(said.route.state))
      throw new KeteError('already_answered', 409);
    const shown = said.route.who.find((w) => w.id === at.agent);
    if (!shown && at.agent !== (await leadOf(tx, talk))) throw new KeteError('agent_unknown', 404);
    await routed(tx, said.id, { state: 'called', who: shown ? [shown] : [] });
    await wake(tx, talk, said, at.agent, {
      must: true,
      because: shown?.because ?? { kind: said.route.state === 'quiet' ? 'chosen' : 'group' },
    });
    await moved(tx, talk.id);
  }
  /** Who answers when nobody is named: an agent that is there, `none`, or nobody chosen. */
  async function setLead(tx: Scoped, id: string, lead: string | null): Promise<void> {
    const talk = await lockCase(tx, id);
    if (talk.kind !== 'talk' || talk.agent) throw new KeteError('not_a_group', 409);
    if (lead && lead !== 'none' && !talk.members.some((m) => m.kind === 'agent' && m.id === lead))
      throw new KeteError('agent_unknown', 404);
    await tx.query('update cases set lead = $2 where id = $1', [id, lead]);
    await signal(tx, { kind: 'case.moved', case: id });
  }

  return { present, mayKnow, leadOf, givenTo, call, wake, reading, route, choose, setLead };
}
export type Waking = ReturnType<typeof createWaking>;
