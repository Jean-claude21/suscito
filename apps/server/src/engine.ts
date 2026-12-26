import { type Base, createBase, Fields, type Named } from '@kete/base';
import { afterCommit, type Database, inSpace, inSystem, type Scoped } from '@kete/core';
import { createFiles, type FileStore } from '@kete/files';
import type { Push } from '@kete/push';
import type { Connections } from '@kete/tools';
import { createViews } from '@kete/views';
import { type Action, type Ask, createTools, createWork, type Signal, type Work } from '@kete/work';
import { peopleTools } from './features/companies/index.ts';
import { serviceTools, USE_TOOL, useTool } from './features/tools/index.ts';
import { fileTools } from './features/files/index.ts';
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
    ]),
    others: [{ name: 'draft', told: 'kept as a draft by a person: it was not sent' }],
  },
  USE_TOOL,
];

type Words = Record<'fr' | 'en', [title: string, before: string]>;
/** What an agent brings by itself, told by e-mail to whoever is away. */
const REMINDERS: Record<'reminder' | 'briefing' | 'alert', Words> = {
  reminder: {
    fr: ['un rappel pour vous', 'Pour le lire :'],
    en: ['a reminder for you', 'To read it:'],
  },
  briefing: {
    fr: ['votre point est prêt', 'Pour le lire :'],
    en: ['your briefing is ready', 'To read it:'],
  },
  alert: {
    fr: ['un problème à regarder', 'Pour le lire :'],
    en: ['a problem to look at', 'To read it:'],
  },
};

type Said = Extract<Signal, { kind: 'said' }>;
/** What a small screen holds, without the marks of a document. */
const brief = (text: string) =>
  text
    .replace(/[*_`#>|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);

/** What is asked, in the words of the matter: the name of an action is not in their language. */
function aboutAsk({ title, values }: Ask['body']): string {
  const { to, subject } = (values ?? {}) as Record<string, unknown>;
  return typeof to === 'string' ? [to, subject].filter(Boolean).join(' · ') : String(title ?? '');
}

export interface EngineOptions {
  db: Database;
  hub: Hub;
  mailer: Mailer;
  publicUrl: string;
  store: FileStore;
  connections: Connections;
  push: Push;
  /** Where a company is written to, when it has an address. */
  mailOf(company: string): Promise<string | null>;
  /** Work is ready for this person: calls the places where their agents think. */
  wanted(owner: string): Promise<void>;
  log(message: string, error?: unknown): void;
}

/** Joins the modules to the world: wakes machines, performs what was accepted, tells people. */
export function createEngine(options: EngineOptions) {
  const { db, hub, mailer, publicUrl, store, connections, push, wanted, mailOf, log } = options;
  const heard = (what: string) => async (tx: Scoped) => {
    const space = await spaceOf(tx);
    afterCommit(tx, () => hub.tell(`company:${space}`, what));
  };
  const base: Base = createBase({
    async onChange(tx, change) {
      await heard('base')(tx);
      await work.recordsMoved(tx, change);
      if (change.state === 'applied') await tell(tx, { kind: 'news', by: change.actor });
    },
    outside,
  });
  const views = createViews({ base, onChange: heard('views') });
  const work: Work = createWork({
    base,
    actions: ACTIONS,
    tell,
    answersFor,
    peopleNames,
    zoneOf: (tx, person) => zoneOf(tx, person),
    briefingTitle: async (tx, person) => {
      const { rows } = await tx.query<{ locale: string }>(
        'select locale from accounts where id::text = $1',
        [person],
      );
      return rows[0]?.locale === 'en' ? 'Briefing' : 'Le point';
    },
  });
  // A file of a talk is seen by those who see the talk; what comes from elsewhere, by all.
  const files = createFiles({
    store,
    visible: `case p.on_kind when 'case' then exists (select 1 from cases c where c.id::text = p.on_id)
      when 'message' then false when 'run' then false else true end`,
  });
  const tools = createTools(work, base, [
    fileTools(files, base),
    peopleTools,
    serviceTools(connections, (...given) => work.act(...given)),
  ]);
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
      case 'talk.seen':
        return afterCommit(tx, () => {
          hub.tell(`company:${space}`, `seen:${signal.case}`);
          hub.tell(`person:${signal.who}`, 'read');
        });
      case 'action.ready':
        return afterCommit(tx, () => aside('action', () => perform(space, signal.action)));
      case 'run.limited':
        return afterCommit(tx, () => plan(signal.until.getTime() - Date.now()));
      case 'due':
        return afterCommit(tx, () => plan(signal.at.getTime() - Date.now()));
      case 'came_back':
        return afterCommit(tx, () =>
          aside('reminder', () => remind(space, signal.case, signal.with)),
        );
      case 'news':
        // In the name of no one: a briefing is hidden from whoever moved things.
        return afterCommit(tx, () =>
          aside('watch', () => inSpace(db, space, (own) => work.watchFor(own, signal.by))),
        );
      case 'request.opened':
        return afterCommit(tx, () => {
          hub.tell(`company:${space}`, 'request');
          aside('notice', () => notify(space, signal.request));
        });
      case 'said':
        return afterCommit(tx, () => aside('notice', () => spoken(space, signal)));
    }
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

  async function peopleNames(tx: Scoped, ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const { rows } = await tx.query<{ id: string; name: string }>(
      'select id::text as id, name from accounts where id::text = any($1)',
      [ids],
    );
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  const notify = (space: string, { id, person, body }: Ask) =>
    write(space, person, {
      key: `request:${id}`,
      path: `requests/${id}`,
      detail: aboutAsk(body),
      words: {
        fr: ['une décision vous attend', 'Pour la lire et répondre :'],
        en: ['a decision awaits you', 'To read it and answer:'],
      },
    });
  /** Said to someone who is away: a device tells it at once, an e-mail never does. */
  async function spoken(space: string, { case: talk, by, text, to }: Said) {
    const name = await inSpace(db, space, async (tx) =>
      by.kind === 'person'
        ? (await peopleNames(tx, [by.id])).get(by.id)
        : (await work.agent(tx, by.id)).definition.name,
    );
    for (const person of to)
      if (!hub.present(`person:${person}`))
        await push.send(person, {
          title: name ?? 'Suscito',
          text: brief(text),
          path: `/c/${space}/talks/${talk}`,
          subject: `talks/${talk}`,
        });
  }
  /** An agent said something at the moment it was asked to: whoever is away learns of it. */
  async function remind(space: string, talk: string, what: keyof typeof REMINDERS) {
    const [people, said] = await inSpace(db, space, async (tx) => [
      (await work.membersOf(tx, talk)).filter((m) => m.kind === 'person'),
      (await work.story(tx, talk)).messages,
    ]);
    const shown = said.findLast((m) => m.run === said.at(-1)?.run && m.piece)?.piece;
    const detail = shown?.kind === 'points' ? shown.points[0]!.label : (said.at(-1)?.text ?? '');
    for (const { id } of people)
      await write(space, id, {
        key: `reminder:${said.at(-1)?.id}:${id}`,
        path: `talks/${talk}`,
        detail,
        words: REMINDERS[what],
      });
  }

  /** For someone who does not have the application open: on their devices, else by e-mail. */
  async function write(
    space: string,
    person: string,
    { key, path, detail, words }: { key: string; path: string; detail: string; words: Words },
  ) {
    if (hub.present(`person:${person}`)) return;
    const { rows } = await inSystem(db, (tx) =>
      tx.query<{ email: string; locale: string; company: string }>(
        `select a.email, a.locale, c.name as company from accounts a, companies c
         where a.id::text = $1 and c.id = $2`,
        [person, space],
      ),
    );
    if (!rows[0]) return;
    const { email, locale, company } = rows[0];
    const at = `/c/${space}/${path}`;
    const [what, before] = words[locale === 'fr' ? 'fr' : 'en'];
    const title = `${company}${locale === 'fr' ? ' ' : ''}: ${what}`;
    const notice = { title, text: brief(detail), path: at, subject: path };
    if (await push.send(person, notice)) return;
    await mailer.send({
      to: email,
      key,
      subject: title,
      text: `${before}\n\n${publicUrl}${at}`,
    });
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
    const replyTo = await mailOf(space);
    let end: Parameters<typeof work.ended>[2];
    try {
      await mailer.send({
        to: to!,
        subject: subject!.includes(mark) ? subject! : `${subject} ${mark}`,
        text: text!,
        ...(replyTo ? { replyTo } : {}),
        key: `action:${id}`,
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
    for (const { space, briefing } of left.briefings)
      aside('briefing', async () => {
        const next = await inSpace(db, space, (tx) => work.ringBriefing(tx, briefing));
        if (next) plan(next.getTime() - Date.now());
      });
    for (const { space, briefing } of left.watches)
      aside('watch', () => inSpace(db, space, (tx) => work.ringWatch(tx, briefing)));
    for (const owner of left.ready) aside('call', () => wanted(owner));
    if (left.next) plan(left.next.getTime() - Date.now() + 200);
  }

  return {
    base,
    files,
    views,
    work,
    tools,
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
