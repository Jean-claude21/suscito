// What is said, and to whom among the people.
import { type Actor, KeteError, type Scoped } from '@kete/core';
import type { Place } from './channels.ts';
import { placeTalk } from './channels.ts';
import { newVote, type VoteInput } from './marks.ts';
import { followersOf, followThread, rootOf, threadSeen } from './threads.ts';
import {
  join,
  markSeen,
  membersOf,
  type Named,
  namedIn,
  openTalk,
  recordTalk,
  type Who,
} from './talks.ts';
import type { Piece } from '@kete/pieces';
import type { Pointed } from './pointed.ts';
import { looked } from './briefings.ts';
import type { Current } from './passes.ts';
import type { Waking } from './waking.ts';
import type { Holders } from './holders.ts';
import type { Matters } from './matters.ts';
import { type Case, type Message, CASE, MESSAGE, json, type Kit, type Spoken } from './model.ts';

export function createWords({
  signal,
  people,
  agents,
  lockCase,
  moved,
  present,
  mayKnow,
  call,
}: Kit & Holders & Matters & Waking) {
  /** A talk between people and agents, or the one of a team or of a record. Only those who are in it see it. */
  async function open(
    tx: Scoped,
    input: { by: Actor } & (
      | Place
      | { record: string }
      | { with: Who[]; title?: string | undefined; group?: boolean | undefined }
    ),
  ): Promise<Case> {
    const id =
      'team' in input || 'project' in input
        ? await placeTalk(tx, input, input.by)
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
  async function seen(tx: Scoped, id: string, who: string, to?: number): Promise<void> {
    if (await markSeen(tx, id, who, to)) await signal(tx, { kind: 'talk.seen', case: id, who });
  }
  async function seenIn(
    tx: Scoped,
    id: string,
    thread: string,
    who: string,
    to?: number,
  ): Promise<void> {
    if (await threadSeen(tx, thread, who, to))
      await signal(tx, { kind: 'talk.seen', case: id, who });
  }
  /** On a record, whoever writes is in the talk, and whoever is named: nobody is invited first. */
  async function gather(
    tx: Scoped,
    talk: Case,
    said: { actor: Actor; text: string },
  ): Promise<Case['members']> {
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
  /** Says something in a case. In a talk, the agents it is for are woken. */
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
      /** The message it answers, beside the talk. What a run says goes where it was called. */
      thread?: string | undefined;
      /** Everyone gives an opinion; the text is the question. */
      vote?: VoteInput | undefined;
      /** Records joined to it: whoever says it may read them. */
      records?: string[] | undefined;
      /** What they looked at when they wrote it: whoever says it sees it. */
      pointed?: Pointed | undefined;
      /** It was said aloud: the voice is one of its files. */
      spoken?: Spoken | undefined;
      /** What an agent had written when it was stopped: it calls no one. */
      cut?: boolean;
    },
  ): Promise<Message> {
    const { records = [], pointed } = input;
    if (!input.text.trim() && !input.bare && !input.piece && !records.length && !pointed)
      throw new KeteError('empty_message');
    const held = await lockCase(tx, input.case);
    const { actor } = input;
    const thread = input.thread ?? (input.run ? await threadOfRun(tx, input.run) : null);
    const root = thread ? await rootOf(tx, held.id, thread) : null;
    // An agent that was at work may still end.
    if (held.channel && held.state === 'closed' && actor.kind !== 'agent')
      throw new KeteError('talk_closed', 409);
    // Announcements are written by a few; what answers one is open to everyone.
    if (held.channel === 'news' && !root && !held.members.some((m) => m.id === actor.id && m.posts))
      throw new KeteError('cannot_publish', 403);
    const { rows } = await tx.query<Message>(
      `insert into messages (space_id, case_id, actor, text, run_id, piece, through, thread, vote, records,
         spoken, pointed)
       values (kete_space(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning ${MESSAGE}`,
      [
        held.id,
        json(input.actor),
        input.text.trim().slice(0, 40_000),
        input.run ?? null,
        input.piece ? json(input.piece) : null,
        input.through ?? null,
        thread,
        input.vote ? json(newVote(input.vote)) : null,
        records,
        input.spoken ? json(input.spoken) : null,
        pointed ? json(pointed) : null,
      ],
    );
    if (held.kind === 'talk') {
      if (held.record) held.members = await gather(tx, held, input);
      if (root) await follows(tx, held, root, input);
      else await markSeen(tx, held.id, actor.id);
      if (!input.cut) await call(tx, held, rows[0]!);
      // What an agent says is told once it is done: it may say several things.
      if (input.actor.kind === 'person') await toPeople(tx, held, rows[0]!);
    }
    await moved(tx, held.id);
    return rows[0]!;
  }
  const threadOfRun = async (tx: Scoped, run: string) =>
    (await tx.query<{ thread: string | null }>('select thread from runs where id = $1', [run]))
      .rows[0]?.thread ?? null;
  /** Whoever wrote in a thread, began it or is named there, is told of what comes next. */
  async function follows(
    tx: Scoped,
    talk: Case,
    root: Pick<Message, 'id' | 'actor'>,
    { actor, text }: Pick<Message, 'actor' | 'text'>,
  ): Promise<void> {
    const named = namedIn(text, await present(tx, talk.members));
    const people = [root.actor, actor, ...named].filter((w) => w.kind === 'person');
    await followThread(tx, root.id, [...new Set(people.map((p) => p.id))]);
    await threadSeen(tx, root.id, actor.id);
  }
  /** Tells the application to whom it is said, among the people. */
  async function toPeople(
    tx: Scoped,
    talk: Case,
    said: Pick<Message, 'actor' | 'text' | 'thread'>,
  ) {
    const people = talk.members.filter((m) => m.kind === 'person' && m.id !== said.actor.id);
    if (!people.length) return;
    // Alone with someone, or announced: it is for each of them. In a thread, for those who follow it.
    const alone = talk.members.length === 2 || (talk.channel === 'news' && !said.thread);
    const following = said.thread ? await followersOf(tx, said.thread, talk) : [];
    const named = alone ? [] : namedIn(said.text, await present(tx, talk.members));
    const to = people
      .map((p) => p.id)
      .filter((id) => alone || following.includes(id) || named.some((n) => n.id === id));
    if (to.length)
      await signal(tx, {
        kind: 'said',
        case: talk.id,
        thread: said.thread,
        by: said.actor,
        text: said.text,
        to,
      });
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

  return { open, inTalk, gather, seen, seenIn, say, toPeople, silent };
}
export type Words = ReturnType<typeof createWords>;
