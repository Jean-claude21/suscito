import type { Scoped } from '@kete/core';
import { KeteError } from '@kete/core';
import { calledBy, Pointed, read, Someone, VoteInput } from '@kete/work';
import { z } from 'zod';
import {
  access,
  allowed,
  type App,
  type Asked,
  id,
  inCompany,
  json,
  may,
  mayAct,
  me,
  type Services,
} from '../../platform/http.ts';
import { checkPointed } from './pointed.ts';

const Attached = z.array(z.uuid()).max(10).default([]);
/** Records joined to a message. */
const Records = z.array(z.uuid()).max(5).default([]);

/** What the microphone gives in a second: 16 bits, 16 kHz. */
const HEARD = 32_000;
interface More {
  thread?: string | undefined;
  vote?: VoteInput | undefined;
  records?: string[];
  pointed?: Pointed | undefined;
  /** The one of its files that holds the voice it was said with. */
  spoken?: string | undefined;
}

/** Conversations: whom they gather, what is said there, and what is put on it. */
export function talkRoutes(co: App, { db, engine, companies, hub }: Services) {
  const { base, files, work } = engine;
  const here = inCompany(db);
  /** A message of a person, with what they join to it. */
  async function say(
    c: Asked,
    tx: Scoped,
    to: string,
    text: string,
    joined: string[],
    { spoken, pointed: shown, ...more }: More = {},
  ) {
    await mayAct(c, tx, to);
    // One joins only what one sees.
    for (const record of more.records ?? []) await base.get(tx, access(c), record);
    const bare = joined.length > 0;
    const voice = spoken ? await voiceOf(c, tx, spoken, joined) : undefined;
    const pointed = shown && (await checkPointed(tx, base, access(c), { me: me(c).id }, shown));
    const said = await work.say(tx, {
      case: to,
      actor: me(c),
      text,
      bare,
      spoken: voice,
      pointed,
      ...more,
    });
    await files.attach(tx, joined, [
      { kind: 'case', id: to },
      { kind: 'message', id: said.id },
    ]);
    return said;
  }
  /** The voice of this message: a sound they sent, among what they join. */
  async function voiceOf(c: Asked, tx: Scoped, file: string, joined: string[]) {
    const { type, size, actor } = await files.get(tx, file);
    if (!joined.includes(file) || type !== 'audio/wav' || actor.id !== me(c).id)
      throw new KeteError('bad_request');
    return { file, seconds: Math.max(1, Math.round(size / HEARD)) };
  }
  const joinedTo = (body: Record<string, unknown>) => {
    const read = Attached.safeParse(body.files);
    if (!read.success) throw new KeteError('too_many_files');
    return read.data;
  };
  /**
   * Opens a talk: with one agent, a new one each time, that begins with words; with one person, the
   * one that lasts; with several, a group; with a team, a
   * project or on a record, the one it has.
   */
  const Opened = z.object({
    with: z.array(Someone).max(60).default([]),
    team: z.uuid().optional(),
    project: z.uuid().optional(),
    record: z.uuid().optional(),
    title: z.string().max(200).optional(),
    /** To speak with it: the first words come after. */
    call: z.boolean().default(false),
    group: z.boolean().optional(),
    text: z.string().max(40_000).default(''),
    records: Records,
    pointed: Pointed.optional(),
    spoken: z.uuid().optional(),
  });
  co.post('/talks', may('work'), async (c) => {
    const body = await json(c);
    const input = read(Opened, body);
    const { team, project, record, records, title, group, spoken, pointed } = input;
    const placed = !!(team || project || record);
    const joined = joinedTo(body);
    const said = input.text.trim();
    await companies.present(c.get('company'), input.with);
    const alone = !placed && !group && input.with.length === 1 && input.with[0]!.kind === 'agent';
    const holds = !!(said || joined.length || records.length || pointed);
    if (alone && !input.call && !holds) throw new KeteError('empty_message');
    return c.json(
      await here(c, async (tx) => {
        if (record) await base.get(tx, access(c), record);
        const named =
          title ??
          (alone
            ? calledBy(said) ||
              (joined[0] ? (await files.get(tx, joined[0])).name : '') ||
              (records[0] ? (await base.get(tx, access(c), records[0])).title : '') ||
              (pointed?.label ?? '')
            : '');
        const talk = await work.open(
          tx,
          record
            ? { by: me(c), record }
            : team
              ? { by: me(c), team }
              : project
                ? { by: me(c), project }
                : { by: me(c), with: input.with, title: named, group },
        );
        if (holds) await say(c, tx, talk.id, said, joined, { records, spoken, pointed });
        if (team || project) hub.tell(`company:${c.get('company')}`, 'work');
        return talk;
      }),
      201,
    );
  });
  co.post('/cases/:id/members', may('work'), async (c) => {
    const { members } = read(z.object({ members: z.array(Someone).max(60) }), await json(c));
    await companies.present(c.get('company'), members);
    // Who changes it stays in it: to go, one leaves.
    await here(c, (tx) => work.setMembers(tx, id(c), [me(c), ...members]));
    return c.body(null, 204);
  });
  /** Who answers when nobody is named. */
  co.post('/cases/:id/lead', may('work'), async (c) => {
    const { lead } = read(
      z.object({ lead: z.union([z.uuid(), z.literal('none')]) }),
      await json(c),
    );
    await here(c, (tx) => work.setLead(tx, id(c), lead));
    return c.body(null, 204);
  });
  /** Several could answer, or someone elsewhere: a person says who. */
  co.post('/cases/:id/messages/:message/choose', may('work'), async (c) => {
    const { agent } = read(z.object({ agent: z.uuid() }), await json(c));
    const message = z.uuid().parse(c.req.param('message'));
    await here(c, (tx) => work.chooseAgent(tx, { case: id(c), message, agent }));
    return c.body(null, 204);
  });
  co.post('/cases/:id/leave', async (c) => {
    await here(c, (tx) => work.leaveTalk(tx, id(c), c.get('account').id));
    return c.body(null, 204);
  });
  /** How far one has read: what came since is still to be read. */
  const Seen = z.object({ to: z.number().int().nonnegative().optional() });
  co.post('/cases/:id/seen', async (c) => {
    const { to } = read(Seen, await json(c));
    await here(c, (tx) => work.seen(tx, id(c), c.get('account').id, to));
    return c.body(null, 204);
  });
  /** What is said, in the talk or in a thread. A question asked to all comes with what they choose from. */
  const Words = z.object({
    text: z.string().max(40_000).default(''),
    thread: z.uuid().optional(),
    vote: VoteInput.optional(),
    records: Records,
    pointed: Pointed.optional(),
    spoken: z.uuid().optional(),
  });
  co.post('/cases/:id/say', may('work'), async (c) => {
    const body = await json(c);
    const joined = joinedTo(body);
    const { text, ...more } = read(Words, body);
    const words = more.vote?.question ?? text;
    return c.json(await here(c, (tx) => say(c, tx, id(c), words, joined, more)), 201);
  });
  const at = (c: Asked) => read(z.uuid(), c.req.param('message'));
  /** One message, and what answers it. */
  co.get('/cases/:id/messages/:message/thread', async (c) =>
    c.json(
      await here(c, async (tx) => {
        const messages = await work.threadOf(tx, id(c), at(c));
        const runs = [...new Set(messages.flatMap((m) => m.run ?? []))];
        return {
          messages,
          files: await files.on(tx, [
            ...messages.map((m) => ({ kind: 'message', id: m.id })),
            ...runs.map((run) => ({ kind: 'run', id: run })),
          ]),
        };
      }),
    ),
  );
  co.post('/cases/:id/messages/:message/seen', async (c) => {
    const { to } = read(Seen, await json(c));
    await here(c, (tx) => work.seenIn(tx, id(c), at(c), c.get('account').id, to));
    return c.body(null, 204);
  });

  /** One corrects what one said, or takes it back with all it held. */
  co.put('/cases/:id/messages/:message/text', may('work'), async (c) => {
    const { text } = read(z.object({ text: z.string().max(40_000) }), await json(c));
    await here(c, async (tx) => {
      const bare = (await files.on(tx, [{ kind: 'message', id: at(c) }])).length > 0;
      await work.edit(tx, { case: id(c), message: at(c), by: me(c) }, text, bare);
    });
    return c.body(null, 204);
  });
  co.delete('/cases/:id/messages/:message', may('work'), async (c) => {
    await here(c, async (tx) => {
      const message = at(c);
      await work.takeBack(tx, { case: id(c), message, by: me(c) });
      for (const { id: file, on } of await files.on(tx, [{ kind: 'message', id: message }])) {
        // Given in another message of the talk, it is still there.
        const given = (await files.places(tx, file)).filter((p) => p.kind === 'message');
        for (const place of on) await files.detach(tx, file, place);
        if (given.length < 2) await files.detach(tx, file, { kind: 'case', id: id(c) });
      }
    });
    return c.body(null, 204);
  });
  /** Makes an agent stop, at work or about to be. */
  co.post('/cases/:id/runs/:run/stop', may('work'), async (c) => {
    const run = read(z.uuid(), c.req.param('run'));
    await here(c, async (tx) => {
      await mayAct(c, tx, id(c));
      await work.stop(tx, { case: id(c), run, by: me(c) });
    });
    return c.body(null, 204);
  });

  /** A gesture on one message. */
  const gesture = <S extends z.ZodType>(
    name: string,
    shape: S,
    job: (
      c: Asked,
      tx: Scoped,
      on: { case: string; message: string; by: ReturnType<typeof me> },
      given: z.output<S>,
    ) => Promise<void>,
  ) =>
    co.put(`/cases/:id/messages/:message/${name}`, may('work'), async (c) => {
      const given = read(shape, await json(c));
      await here(c, (tx) => job(c, tx, { case: id(c), message: at(c), by: me(c) }, given));
      return c.body(null, 204);
    });
  gesture('sign', z.object({ sign: z.string(), on: z.boolean() }), (_, tx, on, given) =>
    work.react(tx, on, given.sign, given.on),
  );
  gesture('pin', z.object({ on: z.boolean() }), async (c, tx, on, given) => {
    await mayTend(c, tx);
    await work.pin(tx, on, given.on);
  });
  const Option = z.string().min(1).max(20);
  gesture('voice', z.object({ option: Option.nullable() }), (_, tx, on, { option }) =>
    work.cast(tx, on, option),
  );
  gesture('decision', z.object({ option: Option }), (c, tx, on, { option }) =>
    work.decide(tx, on, option, allowed(c, 'manage')),
  );

  /** In announcements, only who publishes or manages decides of what is shown to all. */
  async function mayTend(c: Asked, tx: Scoped) {
    if (!allowed(c, 'manage') && !(await work.tends(tx, id(c), c.get('account').id)))
      throw new KeteError('not_allowed', 403);
  }
  const people = (c: Asked, body: Record<string, unknown>) => {
    const { members, publish } = read(
      z.object({
        members: z.array(Someone).max(60).default([]),
        publish: z.array(z.uuid()).max(60).default([]),
      }),
      body,
    );
    const who = publish.map((one) => ({ kind: 'person', id: one }));
    return companies.present(c.get('company'), [...members, ...who]);
  };
  co.post('/channels', may('work'), async (c) => {
    const body = await json(c);
    await people(c, body);
    const manages = allowed(c, 'manage');
    return c.json(
      { id: await here(c, (tx) => work.openChannel(tx, body, me(c), { manages })) },
      201,
    );
  });
  co.post('/channels/:id', may('work'), async (c) => {
    const body = await json(c);
    await people(c, body);
    await here(c, async (tx) => {
      await mayTend(c, tx);
      await work.setChannel(tx, id(c), body, me(c));
    });
    return c.body(null, 204);
  });
  /** What was said, found by its words, in all one reads or in one talk. */
  co.get('/said', async (c) => {
    const { text, talk, before } = read(
      z.object({
        text: z.string().max(200).default(''),
        talk: z.uuid().optional(),
        before: z.coerce.number().optional(),
      }),
      c.req.query(),
    );
    return c.json(
      await here(c, async (tx) => {
        const found = await work.find(tx, { text, talk, before });
        return { found, talks: await work.titles(tx, [...new Set(found.map((m) => m.case))]) };
      }),
    );
  });
}
