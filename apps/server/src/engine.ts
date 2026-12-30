import { type Base, createBase, Fields, type Named } from '@kete/base';
import { type Actor, afterCommit, type Database, inSpace, inSystem, type Scoped } from '@kete/core';
import { createFiles, type FileStore } from '@kete/files';
import { createGoals } from '@kete/goals';
import type { Push } from '@kete/push';
import type { Connections, Reach, Seal } from '@kete/tools';
import { createViews } from '@kete/views';
import { type Action, createTools, createWork, type Signal, type Work } from '@kete/work';
import { answersTo, mailBounds, mailTools } from './features/messages/index.ts';
import { recordContext } from './features/base/index.ts';
import { peopleTools } from './features/companies/index.ts';
import { limitContext, limitsOf, reachFor } from './features/rights/index.ts';
import { serviceTools, USE_TOOL, useTool } from './features/tools/index.ts';
import { createNews, createNotices } from './features/notices/index.ts';
import { aimsOf, goalTools } from './features/goals/index.ts';
import { fileTools, joinedFiles } from './features/files/index.ts';
import { PAPER_SEEN, paperTools } from './features/papers/index.ts';
import { skillDocuments } from './features/skills/index.ts';
import { createSorting } from './features/work/index.ts';
import type { Reader } from './platform/reader.ts';
import type { Hub } from './platform/hub.ts';
import { type Mailer, NotSent } from './platform/mail.ts';

/** What may leave the company. Each has a right, given to the agent or to the attribution. */
const ACTIONS = [
  {
    name: 'send_message',
    title: 'Sends an e-mail',
    fields: Fields.parse([
      { kind: 'text', key: 'to', label: 'To', format: 'email', required: true },
      { kind: 'text', key: 'subject', label: 'Subject', required: true },
      { kind: 'text', key: 'text', label: 'Text', long: true, required: true },
      { kind: 'file', key: 'files', label: 'Files', multiple: true },
    ]),
    others: [{ name: 'draft', told: 'kept as a draft by a person: it was not sent' }],
  },
  USE_TOOL,
];

/** What a service takes in one e-mail, once written in letters. */
const JOINED_SIZE = 25 * 2 ** 20;

const dayIn = (timeZone: string) =>
  new Date().toLocaleDateString('sv', { timeZone, dateStyle: 'short' });

/** Whether who looks may see the record a file is on. */
const IN_REACH = `(kete_reach() is null or exists (select 1 from records r where r.id::text = p.on_id
  and kete_reaches(kete_reach(), r.model_id, r.values, r.made_by)))`;

export interface EngineOptions {
  db: Database;
  hub: Hub;
  mailer: Mailer;
  publicUrl: string;
  store: FileStore;
  connections: Connections;
  push: Push;
  seal: Seal;
  reach: Reach;
  /** Says to whom a message goes, when it names no one. */
  reader?: Reader;
  /** Work is ready for this person: calls the places where their agents think. */
  wanted(owner: string): Promise<void>;
  log(message: string, error?: unknown): void;
}

/** Joins the modules to the world: wakes machines, performs what was accepted, tells people. */
export function createEngine(options: EngineOptions) {
  const { db, hub, mailer, store, connections, wanted, log } = options;
  const heard = (what: string) => async (tx: Scoped) => {
    const space = await spaceOf(tx);
    afterCommit(tx, () => hub.tell(`company:${space}`, what));
  };
  const base: Base = createBase({
    async onChange(tx, change) {
      await heard('base')(tx);
      await work.recordsMoved(tx, change);
      if (change.state !== 'applied') return;
      await tell(tx, { kind: 'news', by: change.actor });
      const models = goals.touched(change);
      const space = await spaceOf(tx);
      const day = dayIn(await zoneOf(tx, await personOf(tx, change.actor)));
      if (space && models.length) afterCommit(tx, () => note(space, models, day));
    },
    outside,
    day: async (tx, actor) => dayIn(await zoneOf(tx, await personOf(tx, actor))),
  });
  const views = createViews({ base, onChange: heard('views') });
  const goals = createGoals({ base });
  const within = mailBounds(base);
  const work: Work = createWork({
    base,
    limits: limitsOf,
    within: (tx, held) => within(tx, held),
    actions: ACTIONS,
    tell,
    answersFor,
    peopleNames,
    people,
    aims: (tx) => aimsOf(goals, tx),
    reads: !!options.reader,
    zoneOf: (tx, person) => zoneOf(tx, person),
    briefingTitle: async (tx, person) => {
      const { rows } = await tx.query<{ locale: string }>(
        'select locale from accounts where id::text = $1',
        [person],
      );
      return rows[0]?.locale === 'en' ? 'Briefing' : 'Le point';
    },
  });
  // A file of a talk is seen by those who see the talk, that of a record by those who see it; what
  // comes from elsewhere, by all.
  const files = createFiles({
    store,
    visible: `case p.on_kind when 'case' then exists (select 1 from cases c where c.id::text = p.on_id)
      when 'message' then false when 'run' then false
      when 'record' then ${IN_REACH} when 'joined' then ${IN_REACH}
      when 'paper' then ${PAPER_SEEN} else true end`,
  });
  const joined = joinedFiles(files);
  const tools = createTools(
    work,
    base,
    [
      fileTools(files, base, work),
      paperTools(base, files, work),
      recordContext(base, joined),
      limitContext(base, work, options.publicUrl),
      peopleTools,
      mailTools(base, work),
      goalTools(goals, work),
      serviceTools(connections, (...given) => work.act(...given)),
    ],
    joined,
    skillDocuments(files),
  );
  const notices = createNotices({
    ...options,
    plan: (at) => plan(at.getTime() - Date.now()),
    async awaits(space, path) {
      const [what, id] = path.split('/');
      if (what !== 'requests') return true;
      const ask = await inSpace(db, space, (tx) => work.request(tx, id!)).catch(() => undefined);
      return ask?.state === 'open';
    },
  });
  const news = createNews({ db, work, notices, names: peopleNames });
  const sort = createSorting({ db, work, reader: options.reader, log });
  const busy = new Set<Promise<void>>();
  let timer: NodeJS.Timeout | undefined;
  let due = Infinity;
  let stopped = false;

  /** Something to do beside the answer. It never fails the request that caused it. */
  function aside(what: string, job: () => Promise<void>) {
    const p = job()
      .catch((error: unknown) => log(`${what} failed`, error))
      .finally(() => busy.delete(p));
    busy.add(p);
  }

  /** Which tables moved in a company, while its goals are being counted again. */
  const moved = new Map<string, Set<string>>();
  /** One at a time in a company: an older figure never lands on a newer one. */
  function note(space: string, models: string[], day: string) {
    const waiting = moved.get(space);
    if (waiting) return models.forEach((m) => waiting.add(m));
    const all = new Set(models);
    moved.set(space, all);
    aside('goals', async () => {
      try {
        while (all.size) {
          const these = [...all];
          all.clear();
          if (await inSpace(db, space, (tx) => goals.noted(tx, these, day)))
            hub.tell(`company:${space}`, 'goals');
        }
      } finally {
        moved.delete(space);
      }
    });
  }

  async function tell(tx: Scoped, signal: Signal) {
    const space = (await spaceOf(tx)) ?? '';
    switch (signal.kind) {
      case 'run.ready':
        return afterCommit(tx, () => aside('call', () => wanted(signal.owner)));
      case 'case.moved':
        return afterCommit(tx, () => {
          hub.tell(`company:${space}`, `case:${signal.case}`);
          // A lease or a wait may now be the next thing due.
          plan(1000);
        });
      case 'project.moved':
        return afterCommit(tx, () => hub.tell(`company:${space}`, 'work'));
      case 'talk.seen':
        return afterCommit(tx, () => {
          hub.tell(`company:${space}`, `seen:${signal.case}`);
          hub.tell(`person:${signal.who}`, 'read');
        });
      case 'run.stopped':
        // The one that works on it knows it; the others have nothing to stop.
        return afterCommit(tx, () => hub.tell(`machines:${signal.owner}`, `stop:${signal.run}`));
      case 'action.ready':
        return afterCommit(tx, () => aside('action', () => perform(space, signal.action)));
      case 'to_route':
        return afterCommit(tx, () => aside('sorting', () => sort(space, signal.message)));
      case 'run.limited':
        return afterCommit(tx, () => plan(signal.until.getTime() - Date.now()));
      case 'due':
        return afterCommit(tx, () => plan(signal.at.getTime() - Date.now()));
      case 'came_back':
        return afterCommit(tx, () =>
          aside('reminder', () => news.brought(space, signal.case, signal.with)),
        );
      case 'news':
        // In the name of no one: a briefing is hidden from whoever moved things.
        return afterCommit(tx, () =>
          aside('watch', () => inSpace(db, space, (own) => work.watchFor(own, signal.by))),
        );
      case 'request.opened':
        return afterCommit(tx, () => {
          hub.tell(`company:${space}`, 'request');
          aside('notice', () => news.asked(space, signal.request));
        });
      case 'said':
        return afterCommit(tx, () =>
          aside('notice', async () => {
            const to = await seeing(space, signal.case, signal.to);
            await news.said(space, { ...signal, to });
          }),
        );
    }
  }

  /** Those of them who may open this talk: one can be named where one does not go. */
  async function seeing(space: string, talk: string, people: string[]): Promise<string[]> {
    const limits = await inSpace(db, space, (tx) => limitsOf(tx, people));
    const kept = [];
    for (const viewer of people) {
      const as = { viewer, reach: reachFor(limits.get(viewer)!) };
      if ((await inSpace(db, space, (tx) => work.titles(tx, [talk]), as)).length) kept.push(viewer);
    }
    return kept;
  }

  /** The files, people and agents a record names. A file named by a record is from then on kept there. */
  async function outside(tx: Scoped, named: Named[]): Promise<Named[]> {
    const { rows } = await tx.query<{ id: string }>(
      `select account_id::text as id from members where company_id = kete_space()
       union all select id::text from agents where deleted_at is null and space_id = kete_space()`,
    );
    const here = new Set(rows.map((r) => r.id));
    const unknown: Named[] = [];
    for (const n of named) {
      if (n.kind === 'who') {
        if (!here.has(n.id)) unknown.push(n);
        continue;
      }
      const file = await files.get(tx, n.id).catch(() => undefined);
      if (!file || (n.pictures && !file.type.startsWith('image/'))) unknown.push(n);
      else await files.attach(tx, [n.id], [{ kind: 'record', id: n.record }]);
    }
    return unknown;
  }

  async function answersFor(tx: Scoped, person: string): Promise<string> {
    // One step only: a replacement who is away too still receives it, nobody is left without.
    const { rows } = await tx.query<{ to: string }>(
      `select replaced_by as to from members where company_id = kete_space()
         and account_id::text = $1 and replaced_by is not null`,
      [person],
    );
    return rows[0]?.to ?? person;
  }

  async function zoneOf(tx: Scoped, person: string): Promise<string> {
    const { rows } = await tx.query<{ zone: string }>(
      'select zone from accounts where id::text = $1',
      [person],
    );
    return rows[0]?.zone ?? 'UTC';
  }

  /** An agent lives by the clock of whoever it belongs to. */
  async function personOf(tx: Scoped, { kind, id }: Actor): Promise<string> {
    if (kind === 'system') {
      // A step of the company: whoever answers for it.
      const { rows } = await tx.query<{ who: string | null }>(
        `select v.definition #>> '{does,who}' as who from attributions a
         join attribution_versions v on v.attribution_id = a.id and v.version = a.version
         where a.id::text = $1`,
        [id],
      );
      return rows[0]?.who ?? id;
    }
    if (kind !== 'agent') return id;
    const { rows } = await tx.query<{ owner: string }>(
      'select owner from agents where id::text = $1',
      [id],
    );
    return rows[0]?.owner ?? id;
  }
  async function people(tx: Scoped) {
    const { rows } = await tx.query<{ id: string; name: string }>(
      `select a.id::text as id, a.name from members m join accounts a on a.id = m.account_id
       where m.company_id = kete_space()`,
    );
    return rows;
  }

  async function peopleNames(tx: Scoped, ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const { rows } = await tx.query<{ id: string; name: string }>(
      'select id::text as id, name from accounts where id::text = any($1)',
      [ids],
    );
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  async function perform(space: string, id: string) {
    const action = await inSpace(db, space, (tx) => work.begin(tx, id));
    if (!action) return;
    if (action.name === USE_TOOL.name) {
      const end = await useTool(db, connections, space, action);
      return inSpace(db, space, (tx) => work.ended(tx, id, end));
    }
    const { to, subject, text } = action.input as Record<string, string>;
    if (action.way === 'draft') {
      const problem = await inSpace(db, space, (tx) => keepDraft(tx, action)).then(
        () => undefined,
        (error: unknown) => String(error instanceof Error ? error.message : error),
      );
      const end = problem ? { state: 'failed' as const, problem } : { state: 'done' as const };
      return inSpace(db, space, (tx) => work.ended(tx, id, end));
    }
    // The answer to this message finds its case again.
    const mark = `[${action.case.slice(0, 8)}]`;
    let end: Parameters<typeof work.ended>[2];
    try {
      const { joined, replyTo, fromName } = await inSpace(db, space, async (tx) => ({
        joined: await joinedTo(tx, action),
        replyTo: await answersTo(tx, action.case),
        fromName: await nameOf(tx),
      }));
      await mailer.send({
        to: to!,
        subject: subject!.includes(mark) ? subject! : `${subject} ${mark}`,
        text: text!,
        fromName,
        ...(replyTo ? { replyTo } : {}),
        key: `action:${id}`,
        ...(joined.length && { files: joined }),
      });
      end = { state: 'done' };
    } catch (error) {
      end = {
        state: error instanceof NotSent ? 'failed' : 'unsure',
        problem: error instanceof Error ? error.message : String(error),
      };
    }
    await inSpace(db, space, (tx) => work.ended(tx, id, end));
  }

  const nameOf = async (tx: Scoped) =>
    (await tx.query<{ name: string }>('select name from companies where id = kete_space()'))
      .rows[0]!.name;

  /** The files that leave with an e-mail. One that is gone stops it: it would say what is not there. */
  async function joinedTo(tx: Scoped, action: Action) {
    const ids = [(action.input as { files?: string[] }).files ?? []].flat();
    const all = [];
    let size = 0;
    for (const id of ids) {
      const file = await files.get(tx, id).catch(() => undefined);
      if (!file) throw new NotSent('a file to join is gone');
      size += file.size;
      if (size > JOINED_SIZE) throw new NotSent('the files to join are too heavy');
      all.push({ name: file.name, bytes: await files.bytes(tx, id) });
    }
    return all;
  }

  /** Nothing leaves: the text is a document of the matter, to be sent by hand or never. */
  async function keepDraft(tx: Scoped, action: Action) {
    const { to, subject, text } = action.input as Record<string, string>;
    const name = `${
      subject!
        .replace(/[\\/:*?"<>|\n]+/g, ' ')
        .trim()
        .slice(0, 100) || 'e-mail'
    }.md`;
    const file = await files.add(tx, {
      name,
      bytes: new TextEncoder().encode(`# ${subject}\n\n${to}\n\n${text}\n`),
      actor: { kind: 'system', id: action.name },
    });
    await files.attach(
      tx,
      [file.id],
      [
        { kind: 'case', id: action.case },
        { kind: 'run', id: action.run },
      ],
    );
  }

  /** One timer for the next thing due. When nothing is, nothing runs and the database sleeps. */
  function plan(ms: number) {
    const at = Date.now() + Math.max(ms, 0);
    if (stopped || at >= due) return;
    clearTimeout(timer);
    due = at;
    timer = setTimeout(
      () => {
        due = Infinity;
        aside('tidy', () => tidy());
      },
      Math.min(Math.max(ms, 0), 2 ** 31 - 1),
    );
  }
  async function tidy(starting = false) {
    const left = await inSystem(db, (tx) => work.tidy(tx, { starting }));
    for (const { space, run } of left.lost) await inSpace(db, space, (tx) => work.lose(tx, run));
    for (const { space, action } of left.unsure)
      await inSpace(db, space, (tx) =>
        work.ended(tx, action, { state: 'unsure', problem: 'stopped' }),
      );
    for (const { space, message } of left.unread) aside('sorting', () => sort(space, message));
    // Accepted, then the server stopped before beginning: nothing left yet, so it is done now.
    if (starting) {
      await inSystem(db, (tx) => files.tidy(tx));
      const { rows } = await inSystem(db, (tx) =>
        tx.query<{ id: string; space: string }>(
          `select id, space_id as space from actions where state = 'ready'`,
        ),
      );
      for (const a of rows) aside('action', () => perform(a.space, a.id));
    }
    // Each on its own: one that fails does not silence the others.
    for (const { space, attribution } of left.rings)
      aside('ring', async () => {
        const next = await inSpace(db, space, (tx) => work.ring(tx, attribution));
        if (next) plan(next.getTime() - Date.now());
      });
    for (const { space, run } of left.waited)
      aside('step', () => inSpace(db, space, (tx) => work.goAhead(tx, run)));
    for (const { space, briefing } of left.briefings)
      aside('briefing', async () => {
        const next = await inSpace(db, space, (tx) => work.ringBriefing(tx, briefing));
        if (next) plan(next.getTime() - Date.now());
      });
    for (const { space, briefing } of left.watches)
      aside('watch', () => inSpace(db, space, (tx) => work.ringWatch(tx, briefing)));
    for (const owner of left.ready) aside('call', () => wanted(owner));
    aside('notices', async () => {
      const next = await notices.release();
      if (next) plan(next.getTime() - Date.now());
    });
    if (left.next) plan(left.next.getTime() - Date.now() + 200);
  }

  return {
    base,
    files,
    views,
    goals,
    work,
    tools,
    notices,
    news,
    /** Told beside the answer: it never fails the request that caused it. */
    told: (job: () => Promise<void>) => aside('notice', job),
    start: () => tidy(true),
    /** Waits for what goes on beside the answers. */
    settle: async () => {
      while (busy.size) await Promise.all(busy);
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
export type Engine = ReturnType<typeof createEngine>;

/** Null when the work is done across companies, as when a machine takes something to do. */
async function spaceOf(tx: Scoped): Promise<string | null> {
  const { rows } = await tx.query<{ space: string | null }>('select kete_space() as space');
  return rows[0]!.space;
}
