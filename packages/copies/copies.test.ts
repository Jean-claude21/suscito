import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createTestDatabase, type TestDatabase, testDatabaseUrl } from '@kete/testing';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { countRows, createCopies, drawKeys, isSealingKey, putBack } from './index.ts';
import { opening, sealing } from './seal.ts';

async function through(
  step: (bytes: AsyncIterable<Buffer>) => AsyncIterable<Buffer>,
  parts: Buffer[],
) {
  const all: Buffer[] = [];
  for await (const some of step(Readable.from(parts))) all.push(some);
  return Buffer.concat(all);
}
/** The same bytes, arriving in pieces of this length. */
const cut = (bytes: Buffer, long: number) =>
  Array.from({ length: Math.ceil(bytes.length / long) }, (_, i) =>
    bytes.subarray(i * long, (i + 1) * long),
  );

describe('sealing', () => {
  const keys = drawKeys();
  const words = Buffer.from('what a company wrote '.repeat(400));

  test('opens as it was, however it arrives, and shows nothing in between', async () => {
    expect(isSealingKey(keys.seals)).toBe(true);
    expect(isSealingKey('short')).toBe(false);
    const sealed = await through(sealing(keys.seals), cut(words, 1000));
    expect(sealed.includes('company')).toBe(false);
    for (const long of [1, 7, 52, 68, 4096, sealed.length])
      expect((await through(opening(keys.opens), cut(sealed, long))).equals(words)).toBe(true);
    const nothing = await through(sealing(keys.seals), []);
    expect((await through(opening(keys.opens), [nothing])).length).toBe(0);
  });

  test('the key that seals does not open; altered, cut or foreign bytes are refused', async () => {
    const sealed = await through(sealing(keys.seals), [words]);
    const refused = (bytes: Buffer, opens = keys.opens) =>
      expect(through(opening(opens), cut(bytes, 500))).rejects.toThrow();
    await refused(sealed, drawKeys().opens);
    expect(() => opening(keys.seals)).toThrow();
    for (const at of [3, 20, 48, 2000, sealed.length - 1]) {
      const altered = Buffer.from(sealed);
      altered[at]! ^= 1;
      await refused(altered);
    }
    await refused(sealed.subarray(0, -1));
    await refused(sealed.subarray(0, 40));
    await refused(Buffer.from('something else altogether, long enough to be read as one of ours'));
  });
});

const admin = testDatabaseUrl();
describe.skipIf(!admin)('a night', () => {
  let from: TestDatabase;
  let dir: string;
  const keys = drawKeys();
  const log = vi.fn();
  const ask = async (url: string, sql: string) => {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      return (await client.query(sql)).rows;
    } finally {
      await client.end();
    }
  };
  const copies = (more: object = {}) =>
    createCopies({ url: from.ownerUrl, dir, seals: keys.seals, log, ...more });

  beforeAll(async () => {
    from = await createTestDatabase(admin!);
    await ask(
      from.ownerUrl,
      `create table homes (id int primary key, name text not null);
       create table things (id serial primary key, home_id int not null references homes, said jsonb);
       alter table things enable row level security;
       alter table things force row level security;
       create policy own on things using (home_id::text = current_setting('kete.space', true));
       insert into homes values (1, 'Été'), (2, 'Two');
       insert into things (home_id, said) select 1 + n % 2, jsonb_build_object('n', n)
         from generate_series(1, 5000) n`,
    );
  });
  afterAll(() => from?.drop());
  beforeEach(async () => {
    log.mockClear();
    dir = await mkdtemp(join(tmpdir(), 'kete-copies-'));
  });
  afterEach(async () => {
    vi.useRealTimers();
    await rm(dir, { recursive: true, force: true });
  });

  test('a copy put back in an empty database holds every row, and its policies', async () => {
    const file = await copies().make();
    expect((await readFile(file)).includes('Été')).toBe(false);
    const back = await createTestDatabase(admin!);
    try {
      const counts = await putBack({ file, opens: keys.opens, url: back.ownerUrl });
      expect(counts).toEqual({ homes: 2, things: 5000 });
      expect(await countRows(from.ownerUrl)).toEqual(counts);
      expect(await ask(back.ownerUrl, 'select name from homes order by id')).toEqual([
        { name: 'Été' },
        { name: 'Two' },
      ]);
      // Whoever obeys the policies still sees nothing without a space.
      expect(await ask(back.url, 'select count(*)::int as n from things')).toEqual([{ n: 0 }]);
      // The next row follows those that were there.
      const [next] = await ask(
        back.ownerUrl,
        'insert into things (home_id) values (1) returning id',
      );
      expect(next.id).toBe(5001);
      await expect(putBack({ file, opens: keys.opens, url: back.ownerUrl })).rejects.toThrow(
        'not empty',
      );
    } finally {
      await back.drop();
    }
  });

  test('an altered copy leaves the database empty', async () => {
    const file = await copies().make();
    const bytes = await readFile(file);
    bytes[bytes.length - 20]! ^= 1;
    await writeFile(file, bytes);
    const back = await createTestDatabase(admin!);
    try {
      await expect(putBack({ file, opens: keys.opens, url: back.ownerUrl })).rejects.toThrow();
      expect(await countRows(back.ownerUrl)).toEqual({});
    } finally {
      await back.drop();
    }
  });

  test('a role held back by the policies makes the copy fail, and nothing stays of it', async () => {
    await expect(copies({ url: from.url }).make()).rejects.toThrow(/pg_dump/);
    expect(await readdir(dir)).toEqual([]);
    expect(await copies().state()).toEqual({ ok: false, last: null });
  });

  test('old copies go once a newer one is whole, and only then', async () => {
    const old = ['2026-12-01T02-00-00Z.copy', '2026-12-20T02-00-00Z.copy'];
    for (const name of [...old, 'notes.txt']) await writeFile(join(dir, name), 'x');
    const now = () => new Date('2026-12-31T02:00:00Z');
    await expect(copies({ now, url: from.url }).make()).rejects.toThrow();
    expect((await readdir(dir)).sort()).toEqual([...old, 'notes.txt']);
    await copies({ now }).make();
    expect((await readdir(dir)).sort()).toEqual([old[1], '2026-12-31T02-00-00Z.copy', 'notes.txt']);
    expect(await copies({ now }).state()).toEqual({ ok: true, last: now() });
    const later = () => new Date('2027-01-01T04:00:00Z');
    expect((await copies({ now: later }).state()).ok).toBe(false);
  });

  test('on the hour, once a night; a night missed is made up at start', async () => {
    const waits: number[] = [];
    const timer = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      _: () => void,
      ms = 0,
    ) => {
      waits.push(ms);
      return { unref: () => undefined };
    }) as unknown as typeof setTimeout);
    try {
      const at = (now: string) => copies({ now: () => new Date(now) });
      await at('2026-12-31T00:30:00Z').start();
      await writeFile(join(dir, '2026-12-31T02-00-00Z.copy'), 'x');
      await at('2026-12-31T02:00:05Z').start();
      await at('2026-12-31T23:00:00Z').start();
      await at('2027-01-02T09:00:00Z').start();
    } finally {
      timer.mockRestore();
    }
    const hours = (n: number) => n * 3_600_000;
    expect(waits).toEqual([60_000, hours(24) - 5000, hours(3), 60_000]);
  });
});
