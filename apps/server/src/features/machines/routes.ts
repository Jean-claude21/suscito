import { inSpace, inSystem, KeteError, type Scoped } from '@kete/core';
import type { Context } from 'hono';
import { streamSSE } from 'hono/streaming';
import { type Case, isAloud, Used } from '@kete/work';
import { z } from 'zod';
import { type App, id, json, type Services } from '../../platform/http.ts';
import { pump } from '../../platform/line.ts';
import { createAssistantDoor, isAssistant } from '../assistants/index.ts';
import { createDoor } from './door.ts';

/** The machines of a person, from their own pages. */
export function ownMachineRoutes(app: App, { places, publicUrl, version }: Services) {
  /** The one line that connects a machine, the same on every system. */
  const withCommand = <T extends { token: string }>(made: T) => ({
    ...made,
    command: `npx -y "${publicUrl}/machine.tgz?v=${version.slice(0, 12)}" ${publicUrl} ${made.token}`,
  });
  app.post('/v1/me/machines', async (c) => {
    const { kind, name } = await json(c);
    const me = c.get('account');
    return c.json(
      kind === 'sandbox' ? await places.addSandbox(me) : withCommand(await places.add(me.id, name)),
      201,
    );
  });
  app.post('/v1/me/machines/:id/key', async (c) =>
    c.json(withCommand(await places.newKey(c.get('account').id, id(c))), 201),
  );
  app.post('/v1/me/machines/:id/retry', async (c) => {
    await places.retry(c.get('account').id, id(c));
    return c.body(null, 204);
  });
  app.post('/v1/me/machines/:id/sign-in', async (c) => {
    await places.signIn(c.get('account').id, id(c), (await json(c)).program);
    return c.body(null, 204);
  });
  app.get('/v1/me/machines/:id/sign-in', async (c) =>
    c.json(await places.signingIn(c.get('account').id, id(c))),
  );
  app.delete('/v1/me/machines/:id', async (c) => {
    await places.remove(c.get('account').id, id(c));
    return c.body(null, 204);
  });
}

/** What a machine itself asks, by its key; and the door its agents work through. */
export function machineRoutes(app: App, services: Services & { machine?: Uint8Array }) {
  const { db, engine, places, hub, publicUrl, version } = services;
  const { work, tools } = engine;
  /** Who hears an agent while it writes, by run: known when the work is taken, forgotten when it ends. */
  const writing = new Map<string, { owner: string; case: string; to: string[] }>();
  const heeds = (run: string, owner: string, at: string, to: string[]) => {
    writing.set(run, { owner, case: at, to });
    // One that never ended does not stay for ever.
    if (writing.size > 500) writing.delete(writing.keys().next().value!);
  };
  /** Those in the talk; on a record, those who see it. */
  const listeners = async (tx: Scoped, talk: Case) =>
    (await work.hearers(tx, talk)).map((id) => `person:${id}`);
  const door = createDoor(
    db,
    engine,
    (space, at, tool) => hub.tell(`company:${space}`, `step:${at}:${tool}`),
    (space, { run, case: talk, asker }) => {
      const heard = writing.get(run.id);
      if (heard) heeds(run.id, heard.owner, talk.id, asker ? [`person:${asker}`] : []);
      hub.tell(`company:${space}`, `case:${talk.id}`);
    },
  );
  const assistantDoor = createAssistantDoor(services);
  app.post('/mcp', (c) => (isAssistant(c) ? assistantDoor : door)(c));
  const machine = (c: Context) =>
    places.byToken(/^Bearer (.+)$/.exec(c.req.header('authorization') ?? '')?.[1] ?? '');
  const names = (said: unknown) =>
    String(said ?? '')
      .split(',')
      .filter((name) => /^[a-z][a-z0-9-]{0,39}$/.test(name))
      .slice(0, 8);
  if (services.machine)
    app.get('/machine.tgz', (c) =>
      c.body(services.machine as Uint8Array<ArrayBuffer>, 200, {
        'content-type': 'application/gzip',
      }),
    );
  app.get('/machine/events', async (c) => {
    const place = await machine(c);
    await places.arrived(place, names(c.req.query('agents')), names(c.req.query('out')));
    return streamSSE(c, async (stream) => {
      // Its version, then what became ready while it was away.
      const queue = [`version:${version}`, 'work'];
      let wake = () => {};
      const heard = (e: string) => {
        if (!queue.includes(e)) queue.push(e);
        wake();
      };
      const off = [
        hub.listen(`machine:${place.id}`, heard),
        hub.listen(`machines:${place.owner}`, heard),
      ];
      // Their open pages show that it is here, then that it left.
      hub.tell(`person:${place.owner}`, 'machine');
      const left = () => {
        off.splice(0).forEach((stop) => stop());
        hub.tell(`person:${place.owner}`, 'machine');
        wake();
      };
      stream.onAbort(left);
      await pump(stream, queue, (w) => (wake = w));
      left();
    });
  });
  app.post('/machine/sign-in', async (c) => {
    places.signInSaid(await machine(c), await json(c));
    return c.body(null, 204);
  });
  app.post('/machine/claim', async (c) => {
    const place = await machine(c);
    const { owner } = place;
    const { programs, busy } = z
      .object({ programs: z.array(z.string().max(40)).max(8), busy: z.boolean() })
      .parse(await json(c));
    // With no program able to work, it only says that it is there.
    const claim = async () =>
      programs.length
        ? inSystem(db, (tx) => work.claim(tx, owner, { place: place.id, programs }))
        : null;
    const got = await claim().catch((error: unknown) => {
      if (error instanceof KeteError && error.code === 'busy') return null;
      throw error;
    });
    places.busy(place, busy || !!got);
    if (!got) return c.body(null, 204);
    hub.tell(`company:${got.space}`, `case:${got.run.case}`);
    const { rows } = await inSystem(db, (tx) =>
      tx.query<{ locale: string }>('select locale from accounts where id = $1', [owner]),
    );
    const language = rows[0]?.locale === 'en' ? 'English' : 'French';
    const { prompt, aloud } = await inSpace(db, got.space, async (tx) => {
      const now = await work.current(tx, got.run.id);
      const zone = await work.clockOf(tx, now);
      const today = `${new Date().toLocaleString('sv', { timeZone: zone, dateStyle: 'short', timeStyle: 'short' })} in ${zone}`;
      if (isAloud(now)) heeds(got.run.id, owner, got.run.case, await listeners(tx, now.case));
      return { prompt: await tools.brief(tx, now, today, language), aloud: isAloud(now) };
    });
    const program = await inSpace(
      db,
      got.space,
      async (tx) => (await work.agent(tx, got.run.agent!)).definition.thinks?.program,
    );
    return c.json({
      run: got.run.id,
      ...(program && { program }),
      space: got.space,
      prompt,
      aloud,
      door: { url: `${publicUrl}/mcp`, token: got.token },
    });
  });
  /**
   * What an agent is writing, before it is said. Whoever sees the talk sees it come; it goes by, and is
   * kept nowhere: what counts is what it says in the end.
   */
  app.post('/machine/runs/:id/said', async (c) => {
    const { owner } = await machine(c);
    const { text } = z.object({ text: z.string().max(40_000) }).parse(await json(c));
    const run = id(c);
    const heard = writing.get(run);
    if (heard?.owner === owner)
      for (const to of heard.to) hub.tell(to, `saying:${heard.case}:${run}:${text}`);
    return c.body(null, 204);
  });
  const End = z.object({
    space: z.uuid(),
    how: z.enum(['done', 'limit', 'signed_out', 'error']),
    said: z.string().max(40_000).default(''),
    until: z.coerce.date().optional(),
    problem: z.string().max(1000).optional(),
    program: z.string().max(60).optional(),
    used: Used.optional(),
  });
  app.post('/machine/runs/:id/end', async (c) => {
    const place = await machine(c);
    const read = End.safeParse(await json(c));
    if (!read.success) throw new KeteError('bad_request');
    const { space, how, said, until, problem, program, used } = read.data;
    writing.delete(id(c));
    const elsewhere = (how === 'limit' || how === 'signed_out') && (await places.another(place));
    await inSpace(db, space, async (tx) => {
      const { rows } = await tx.query<{ owner: string; thinks?: object }>(
        `select r.owner, a.definition -> 'thinks' as thinks
         from runs r join agents a on a.id = r.agent_id where r.id = $1`,
        [id(c)],
      );
      const tied = !!rows[0]?.thinks && Object.keys(rows[0].thinks).length > 0;
      if (rows[0]?.owner !== place.owner) throw new KeteError('run_unknown', 404);
      await work.finish(tx, id(c), {
        how: how === 'signed_out' ? 'limit' : how,
        said,
        // Signed out: it waits, and starts again as soon as the machine comes back.
        ...(elsewhere && !tied
          ? { until: new Date() }
          : how === 'signed_out'
            ? { until: new Date(Date.now() + 86_400_000) }
            : until
              ? { until }
              : {}),
        ...(problem ? { problem } : {}),
        ...(program ? { program } : {}),
        ...(used ? { used } : {}),
      });
    });
    if (how === 'signed_out') await places.signedOut(place);
    return c.body(null, 204);
  });
}
