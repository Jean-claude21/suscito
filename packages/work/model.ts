// What the engine keeps, and how it is read from the database.
import { createHash } from 'node:crypto';
import { type Access, applyValues, type Base, type Fields, type Values } from '@kete/base';
import { type Actor, KeteError, type Scoped } from '@kete/core';
import type { Pointed } from './pointed.ts';
import type { Piece } from '@kete/pieces';
import type { z } from 'zod';
import { AgentDefinition, Attribution, type FactRef, type Right } from './domain.ts';
import type { Redo } from './redo.ts';
import type { TalkMember } from './talks.ts';
import type { Channel } from './channels.ts';
import type { Mark, Vote } from './marks.ts';
import type { Called, Route } from './waking.ts';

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
  /** Where it belongs, and the role it goes with: whoever holds this role holds it. */
  team: string | null;
  role: string | null;
}
export interface Case {
  id: string;
  /** A trial works for real, and nothing it does leaves nor stays. */
  kind: 'case' | 'talk' | 'trial';
  title: string;
  state: 'open' | 'closed';
  /** The one agent a person talks to. In a group there may be several: see `members`. */
  agent: string | null;
  by: Actor;
  created: Date;
  moved: Date;
  /** Only those who are in it know of it. */
  private: boolean;
  /** The attribution a trial tries. */
  tries: string | null;
  /** The change of a skill it tries, on a work of before. */
  triesChange: string | null;
  /** The talk of a team. */
  team: string | null;
  /** The talk held on a record. */
  record: string | null;
  /** The talk of a project. */
  project: string | null;
  /** One of the talks of a team or of a project, or of the whole company. */
  channel: Channel | null;
  /** What it is for. */
  about: string;
  /** Where a channel is kept. */
  ofTeam: string | null;
  ofProject: string | null;
  /** Several people and agents, chosen freely: one may come in, go, and rename it. */
  group: boolean;
  /** The agent that answers when nobody is named and none was given what answers; `none`: nobody. */
  lead: string | null;
  members: TalkMember[];
  /** It is not for the company, or not to be done. */
  aside: Aside | null;
}
type Seen = { by: Actor; at: string };
export interface Aside extends Seen {
  /** In one word, that the application knows how to say. */
  why: string;
  text: string;
  /** Someone wanted it treated all the same. */
  back?: Seen;
  /** Someone read it, and left it there. */
  seen?: Seen;
}
/** As it stands in a list, for who looks. */
export type Listed = Case & {
  waiting: number;
  working: number;
  /** Someone is at it right now: the rest of what is in hand only waits its turn. */
  running: boolean;
  /** When an agent comes back to it by itself, if nothing happens before. */
  back: Date | null;
  /** What others said since they last read it, when they are in it. */
  unread: number;
  /** `aside`: the answer went to one person alone. */
  last: { actor: Actor; text: string; aside: boolean } | null;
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
/** `waiting`: it was woken, and its moment has not come. */
export type RunState =
  'ready' | 'running' | 'done' | 'asked' | 'failed' | 'dropped' | 'skipped' | 'waiting';
export interface Run {
  id: string;
  case: string;
  attribution: string | null;
  attributionVersion: number | null;
  agent: string | null;
  owner: string | null;
  state: RunState;
  woken: FactRef[];
  /** What a person answered. `redo`: they asked for another version of what it had made. */
  note: { question: string; answer: string; redo?: Redo } | null;
  refusals: number;
  attempts: number;
  /** Whether it has to answer. In a group, an agent that is not named may stay silent. */
  must: boolean;
  notBefore: Date | null;
  /** The agent chose to come back then: why. */
  back: string | null;
  /** Nobody wrote: the hour of a briefing came, and it tells of what changed since. */
  briefing: string | null;
  since: Date | null;
  /** Spoken aloud with a person. */
  call: boolean;
  /** In a talk, whom it works for. */
  asker: string | null;
  /** The talk it was asked in, when its answer went to them alone. */
  asideOf: string | null;
  /** The message whose thread it answers in. */
  thread: string | null;
  /** In a group, what made it the one to answer. */
  because: Called | null;
  /** Who made it stop, before its end. */
  stopped: { by: Actor; at: string } | null;
  /** Of a call, once it is over. */
  summary: Summary | null;
  /** Between two briefings: something moved, and it speaks only if it matters. */
  watching: boolean;
  /** Nobody waits for it: it looks at what people corrected in this work. */
  learns: string | null;
  /** The moment it waited for. */
  waitedFor: Date | null;
  /** The records a step that nobody holds made or changed. */
  made: string[];
  problem: string | null;
  created: Date;
  started: Date | null;
  ended: Date | null;
}
/** A voice kept with a message. */
export interface Spoken {
  file: string;
  seconds: number;
}
/** What a call came to. */
export interface Summary {
  said: string[];
  next: string[];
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
  /** Done otherwise than asked: one of its `others`, chosen by a person. */
  way: string | null;
  result: unknown;
  problem: string | null;
  at: Date;
}
export type RequestKind =
  'action' | 'question' | 'result' | 'change' | 'trouble' | 'lesson' | 'access' | 'skill' | 'trust';
export interface Ask {
  id: string;
  case: string | null;
  run: string | null;
  action: string | null;
  change: string | null;
  kind: RequestKind;
  person: string;
  /** Whose it is, when it was put to whoever stands in for them. */
  standsFor: string | null;
  body: Record<string, unknown>;
  state: 'open' | 'answered' | 'withdrawn';
  answer: Record<string, unknown> | null;
  answeredBy: Actor | null;
  answeredAt: Date | null;
  at: Date;
  /** Where it comes from, to say who asks. */
  caseTitle: string | null;
  /** It comes from a trial: nothing of it is for real. */
  trial: boolean;
  agent: string | null;
  attribution: string | null;
}
export interface Message {
  id: string;
  case: string;
  actor: Actor;
  text: string;
  /** Something to look at. */
  piece: Piece | null;
  run: string | null;
  /** What a person thought of it, when an agent brought it by itself. */
  useful: boolean | null;
  /** The program that wrote it in their name. */
  through: string | null;
  /** The answer went to one person alone: some of those present may not see these models. */
  aside: { talk: string; to: string; models: string[] } | null;
  /** To whom it goes, when it names no one. */
  route: Route | null;
  /** The message whose thread it is in. */
  thread: string | null;
  pinned: { by: Actor; at: string } | null;
  vote: Vote | null;
  /** Records joined to it, by their ids. */
  records: string[];
  /** What they looked at, or showed, when they wrote it. */
  pointed: Pointed | null;
  /** Said aloud: the file that holds the voice. The text is what was understood of it. */
  spoken: Spoken | null;
  /** Corrected since, and when. */
  edited: Date | null;
  /** Taken back: only its place is left, for what answers it. */
  gone: boolean;
  marks: Mark[];
  /** Its thread, once there is one. `seen`: how far whoever looks read it, when they follow it. */
  replies: { n: number; last: number; at: string; who: Actor[]; seen: number | null } | null;
  position: number;
  at: Date;
}
export interface ActionKind {
  name: string;
  /** What it does, in words an agent and a person understand. */
  title: string;
  fields: z.output<typeof Fields>;
  /** What a person may have done instead. `told`: what the agent then reads. */
  others?: { name: string; told: string }[];
  /** Reached through another tool, that says who decides: never offered by itself. */
  inner?: boolean;
  /** What comes back comes from outside, and the agent of a talk goes on with it. */
  answers?: boolean;
}
/** Who decides of an action, when its agent's rights do not say. */
export interface Gate {
  person: string;
  /** In a few words, what the person decides. */
  title: string;
  /** False in a trial, for what would have been done without asking. */
  asks?: boolean;
}
/** What the application narrows in one matter. It never gives more than the agent has. */
export interface Bounds {
  access?: Access;
  /** At most this. Without what it holds: whether it may be asked for at all. */
  right(
    name: string,
    input?: Values,
  ): Promise<{
    right: Right;
    /** A person decides, and may only have this done of it: one of its `others`. */
    just?: string;
  }>;
}
/** What the application is told, inside the transaction. Reach outside only `afterCommit`. */
export type Signal =
  | { kind: 'run.ready'; owner: string }
  /** The subscription reached its limit: the work waits until then. */
  | { kind: 'run.limited'; case: string; owner: string; until: Date }
  | { kind: 'request.opened'; request: Ask }
  /** Something comes then: the application looks again at that moment. */
  | { kind: 'due'; at: Date }
  /** An agent spoke in a talk without being spoken to. */
  | { kind: 'came_back'; case: string; with: 'reminder' | 'briefing' | 'alert' }
  /** Something was said to these people: alone with them, or naming them. */
  | { kind: 'said'; case: string; thread: string | null; by: Actor; text: string; to: string[] }
  /** As many as was allowed this month. `agent` null: all of them together. */
  | { kind: 'capped'; agent: string | null; works: number }
  /** It went on by itself, and was corrected too often: a person is asked again. */
  | { kind: 'asks_again'; attribution: string; agent: string; owner: string }
  /** Something that the whole space may see happened. */
  | { kind: 'news'; by: Actor }
  /** A message names no one: a reader says to whom it goes. */
  | { kind: 'to_route'; message: string }
  /** A person made this agent stop: its program has nothing more to do. */
  | { kind: 'run.stopped'; run: string; owner: string }
  | { kind: 'action.ready'; action: string }
  | { kind: 'case.moved'; case: string }
  /** A project moved: every open screen shows it. */
  | { kind: 'project.moved' }
  /** Someone read a talk to the end. */
  | { kind: 'talk.seen'; case: string; who: string };
/** How far someone goes, as the application worked it out. */
export interface Limit {
  access: Access;
  cases: 'none' | 'read' | 'write';
}
export interface WorkOptions {
  base: Base;
  /** What people and agents are allowed, by id. One that is not told of is not limited. */
  limits?: (tx: Scoped, ids: string[]) => Promise<Map<string, Limit>>;
  actions?: ActionKind[];
  /** What holds in this matter, beside what its agents may do. */
  within?: (tx: Scoped, held: Case) => Promise<Bounds | null>;
  tell?: (tx: Scoped, signal: Signal) => void | Promise<void>;
  /** Who answers for a person today: their replacement when they are away. */
  answersFor?: (tx: Scoped, person: string) => Promise<string>;
  /** The clock a person lives by, such as `Europe/Paris`. */
  zoneOf?: (tx: Scoped, person: string) => Promise<string>;
  /** What the conversation of a briefing is called, in the language of this person. */
  briefingTitle?: (tx: Scoped, person: string) => Promise<string>;
  /** The names of people, who are known to the application only. */
  peopleNames?: (tx: Scoped, ids: string[]) => Promise<Map<string, string>>;
  /** Whether something reads the messages that name no one, on `to_route`. */
  reads?: boolean;
  /** Every person here, by name: on a record, one calls whoever is needed. */
  people?: (tx: Scoped) => Promise<{ id: string; name: string }[]>;
  /**
   * What each team and project wants to reach, by its id, in words: they are kept elsewhere. Under
   * `company`, what is for everyone.
   */
  aims?: (tx: Scoped) => Promise<Map<string, string[]>>;
}
/** Without news from a machine for this long, its run is taken back. */
export const LEASE_MINUTES = 5;
export const PASSES = 3;
/** What an attribution may do in a row in one case before a person looks. */
export const TURNS = 3;
/** How often agents may call one another in a talk without a word of a person. */
export const CALLS = 6;
/** How often an agent may put off the same work, or wait in the same case. */
export const BACKS = 12;
export const AGENT = 'id, owner, definition';
export const CASE = `id, kind, title, state, agent_id as agent, created_by as by,
  created_at as created, moved_at as moved, private, team_id as team,
  record_id as record, project_id as project, channel, aside, purpose as about, of_team as "ofTeam",
  of_project as "ofProject", tries, tries_change as "triesChange", lead,
  (kind = 'talk' and num_nonnulls(agent_id, team_id, record_id, project_id) = 0 and pair is null
    and channel is null) as "group",
  (select coalesce(jsonb_agg(jsonb_build_object('kind', t.kind, 'id', t.id,
     'seen', t.seen, 'home', t.home, 'posts', t.posts) order by t.position), '[]') from talk_members t where t.case_id = cases.id) as members`;
export const FACT =
  'id, case_id as "case", name, version, values, outside, actor, run_id as run, at';
export const RUN = `id, case_id as "case", attribution_id as attribution,
  attribution_version as "attributionVersion", agent_id as agent, owner, state, woken, note, refusals,
  attempts, must, not_before as "notBefore", back, briefing_id as briefing, since, watching, call,
  asker, aside_of as "asideOf", because, thread, stopped, summary, learns, waited_for as "waitedFor", made,
  problem, created_at as created, started_at as started,
  ended_at as ended`;
export const ACTION =
  'id, case_id as "case", run_id as run, name, input, key, state, way, result, problem, at';
/** Trouble with an action knows the action, not its run. */
export const ASK_RUN =
  'coalesce(requests.run_id, (select a.run_id from actions a where a.id = requests.action_id))';
export const ASK = `id, case_id as "case", run_id as run, action_id as action, change_id as change, kind,
  person, stands_for as "standsFor", body, state, answer, answered_by as "answeredBy",
  answered_at as "answeredAt", at,
  (select title from cases c where c.id = requests.case_id) as "caseTitle",
  coalesce((select c.kind = 'trial' from cases c where c.id = requests.case_id), false) as trial,
  (select r.agent_id from runs r where r.id = ${ASK_RUN}) as agent,
  (select v.definition ->> 'name' from runs r join attribution_versions v
     on v.attribution_id = r.attribution_id and v.version = r.attribution_version
   where r.id = ${ASK_RUN}) as attribution`;
export const MESSAGE = `id, case_id as "case", actor, text, piece, run_id as run, useful, through, aside, route, thread,
  pinned, vote, records, pointed, spoken, edited_at as edited, gone_at is not null as gone, position::float8 as position, at,
  (select coalesce(jsonb_agg(jsonb_build_object('kind', k.kind, 'id', k.id, 'voted', k.voted,
     'value', k.value) order by k.position), '[]') from marks k where k.message_id = messages.id) as marks,
  (select jsonb_build_object('n', count(*), 'last', max(r.position), 'at', max(r.at),
     'who', jsonb_agg(distinct r.actor),
     'seen', (select f.seen from followed f where f.thread = messages.id and f.who = kete_viewer()))
   from messages r where r.thread = messages.id and r.gone_at is null having count(*) > 0) as replies`;
/** What is still to be read: said, or taken back with answers below. */
export const STANDS = `(gone_at is null or exists
  (select 1 from messages r where r.thread = messages.id and r.gone_at is null))`;
export const hash = (token: string) => createHash('sha256').update(token).digest('hex');
export const json = (value: unknown) => JSON.stringify(value);
export const sorted = (values: Values) =>
  Object.fromEntries(Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1)));
export function checked(fields: z.output<typeof Fields>, raw: Record<string, unknown>): Values {
  const { values, problems } = applyValues(fields, {}, raw, true);
  if (problems.length) throw new KeteError('bad_values', 422, { problems });
  return values;
}

/** What every part of the engine is given. */
export interface Kit {
  base: Base;
  kinds: Map<string, ActionKind>;
  signal(tx: Scoped, s: Signal): Promise<void>;
  answersFor: WorkOptions['answersFor'];
  limits: NonNullable<WorkOptions['limits']>;
  within: NonNullable<WorkOptions['within']>;
  zoneOf: NonNullable<WorkOptions['zoneOf']>;
  peopleNames: WorkOptions['peopleNames'];
  people: WorkOptions['people'];
  reads: boolean;
  briefingTitle: NonNullable<WorkOptions['briefingTitle']>;
}
