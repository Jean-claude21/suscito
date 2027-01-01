import { join } from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { type ServerType, serve } from '@hono/node-server';
import { createDatabase, runMigrations } from '@kete/core';
import { diskStore } from '@kete/files';
import { createTestDatabase } from '@kete/testing';
import { startMachine } from '@suscito/machine';
import type { Mail, Mailer } from '../src/platform/mail.ts';
import { twoWays } from '../src/platform/line.ts';
import type { Pages } from '../src/platform/pages.ts';
import { MIGRATIONS } from '../src/migrations.ts';
import { createServer, type ServerOptions } from '../src/server.ts';

export const PASSWORD = 'a long password';

/** A whole installation on a real port, with a database of its own. */
export async function createWorld(
  adminUrl: string,
  pages?: Pages,
  more: Partial<ServerOptions> | ((url: string) => Partial<ServerOptions>) = {},
) {
  const test = await createTestDatabase(adminUrl);
  const db = createDatabase(test.url);
  await runMigrations(db, MIGRATIONS);
  const dir = await mkdtemp(join(tmpdir(), 'suscito-files-'));
  const sent: Mail[] = [];
  const errors: string[] = [];
  /** What the machines wrote: to understand a failure. */
  const journal: string[] = [];
  const post: { fail?: () => Error } = {};
  const mailer: Mailer = {
    async send(mail) {
      if (post.fail && mail.key?.startsWith('action:')) throw post.fail();
      sent.push(mail);
    },
  };
  let handle: (request: Request, env: object) => Response | Promise<Response> = () =>
    new Response();
  const http = await new Promise<ServerType>((ok) => {
    const s = serve(
      {
        fetch: (r, env) => handle(r, env),
        port: 0,
        hostname: '127.0.0.1',
        websocket: twoWays(),
      },
      () => ok(s),
    );
  });
  const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  const { app, engine, places, calling } = createServer({
    ...(typeof more === 'function' ? more(url) : more),
    db,
    mailer,
    store: diskStore(dir),
    publicUrl: url,
    version: 'test',
    secretsKey: Buffer.alloc(32, 'k').toString('base64'),
    anywhere: true,
    ...(pages && { pages }),
    log: (message, error) => errors.push(`${message} ${String(error ?? '')}`),
  });
  handle = (r, env) => app.fetch(r, env);
  await engine.start();
  const machines: ReturnType<typeof startMachine>[] = [];

  async function call(cookie: string, method: string, path: string, body?: unknown) {
    const answer = await fetch(url + path, {
      method,
      headers: { cookie, 'content-type': 'application/json' },
      ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }),
    });
    const text = await answer.text();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let read: any = text;
    try {
      read = JSON.parse(text);
    } catch {
      // Not JSON: an export, or nothing.
    }
    return { status: answer.status, body: read, cookie: answer.headers.get('set-cookie') };
  }
  /** Someone signed in, with short ways to ask. */
  async function person(name: string, locale: 'fr' | 'en' = 'en') {
    const email = `${name}@example.org`;
    const form = { email, name, password: PASSWORD, confirm: PASSWORD, terms: true, locale };
    const { body, cookie } = await call('', 'POST', '/auth/sign-up', form);
    const jar = cookie!.split(';')[0]!;
    return {
      id: body.id as string,
      email,
      jar,
      get: (path: string) => call(jar, 'GET', path),
      post: (path: string, b?: unknown) => call(jar, 'POST', path, b),
      put: (path: string, b?: unknown) => call(jar, 'PUT', path, b),
      delete: (path: string) => call(jar, 'DELETE', path),
      send: async (
        path: string,
        name: string,
        bytes: Uint8Array<ArrayBuffer> | string,
        on?: string,
      ) => {
        const query = new URLSearchParams({ name, ...(on && { on }) });
        const answer = await fetch(`${url}${path}/files?${query}`, {
          method: 'POST',
          headers: { cookie: jar, 'content-type': 'application/octet-stream' },
          body: bytes,
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return { status: answer.status, body: (await answer.json()) as any };
      },
    };
  }
  type Person = Awaited<ReturnType<typeof person>>;

  return {
    url,
    /** The database as its owner, who sees every row. */
    ownerUrl: test.ownerUrl,
    db,
    sent,
    errors,
    journal,
    post,
    engine,
    places,
    calling,
    call,
    person,
    /** A company where a message is understood by Nora, then answered by Paul with a person's word. */
    async company(owner: Person, name = 'Company') {
      const { body } = await owner.post('/v1/companies', { name });
      const c = `/v1/c/${body.id}`;
      const fields = [
        { kind: 'text', key: 'title', label: 'Name' },
        { kind: 'text', key: 'email', label: 'E-mail', format: 'email' },
      ];
      await owner.post(`${c}/changes`, { ops: [{ kind: 'model.create', name: 'Person', fields }] });
      const nora = await owner.post(`${c}/agents`, { definition: { name: 'Nora' } });
      const paul = await owner.post(`${c}/agents`, { definition: { name: 'Paul' } });
      const field = (key: string) => ({
        kind: 'text',
        key,
        label: key,
        long: true,
        required: true,
      });
      await owner.post(`${c}/attributions`, {
        definition: {
          name: 'Understand',
          purpose: 'Say what is asked.',
          holder: { kind: 'agent', id: nora.body.id },
          wake: { facts: ['message'] },
          result: { fact: 'need', fields: [field('what')] },
        },
      });
      await owner.post(`${c}/attributions`, {
        definition: {
          name: 'Answer',
          purpose: 'Answer them.',
          holder: { kind: 'agent', id: paul.body.id },
          wake: { facts: ['need'] },
          result: { fact: 'answered', fields: [field('summary')] },
        },
      });
      const door = await owner.post(`${c}/door`);
      return { path: c, id: body.id as string, door: door.body.url as string, nora: nora.body };
    },
    /** Invites someone, who arrives. `path`: the address of the company. */
    async join(path: string, by: Person, who: Person, role: string) {
      const { body } = await by.post(`${path}/members`, { email: who.email, role });
      const token = new URL(body.link).searchParams.get('token');
      const { status } = await who.post('/v1/join', { token });
      if (status !== 200) throw new Error(`could not join: ${status}`);
    },
    async machine(owner: Person, env: Record<string, string> = {}) {
      const { body } = await owner.post('/v1/me/machines', { name: 'Desk' });
      const machine = startMachine({
        server: url,
        token: body.token,
        agents: [standIn(env)],
        log: (line) => journal.push(`${new Date().toISOString().slice(14, 23)} ${line}`),
      });
      machines.push(machine);
      return { ...machine, token: body.token as string };
    },
    async stop() {
      await Promise.all(machines.map((m) => m.stop()));
      engine.stop();
      await places.settle();
      await engine.settle();
      (http as import('node:http').Server).closeAllConnections();
      http.close();
      await db.end();
      await test.drop();
      await rm(dir, { recursive: true, force: true });
    },
  };
}
/** The day a company lives by until it says otherwise: not always that of the machine of the trials. */
export const todayThere = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
/** The program that thinks, in the trials. */
export const standIn = (env: Record<string, string> = {}, id = 'stand-in') => ({
  id,
  program: { command: process.execPath, args: [join(import.meta.dirname, 'agent.mjs')], env },
});
export type World = Awaited<ReturnType<typeof createWorld>>;

export async function until<T>(what: () => Promise<T | undefined | false | null>): Promise<T> {
  const end = Date.now() + 15_000;
  for (;;) {
    const got = await what();
    if (got) return got;
    if (Date.now() > end) throw new Error(`never happened: ${what}`);
    await new Promise((ok) => setTimeout(ok, 50));
  }
}
export type Person = Awaited<ReturnType<World['person']>>;
export { createTestDevice, type TestDevice } from '@kete/testing';
