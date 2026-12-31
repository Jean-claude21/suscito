import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  CORE_MIGRATIONS,
  createDatabase,
  type Database,
  inSpace,
  inSystem,
  runMigrations,
} from '@kete/core';
import { createTestDatabase, testDatabaseUrl } from '@kete/testing';
import { strToU8, zipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  createFiles,
  diskStore,
  type Files,
  FILES_MIGRATIONS,
  isShown,
  textOf,
  typeOf,
} from './index.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('files', () => {
  let made: Awaited<ReturnType<typeof createTestDatabase>>;
  let db: Database;
  let dir: string;
  let files: Files;
  const one = randomUUID();
  const two = randomUUID();
  const actor = { kind: 'person', id: 'p1' } as const;
  const text = strToU8('Bonjour à tous');

  beforeAll(async () => {
    [made, dir] = await Promise.all([
      createTestDatabase(url!),
      mkdtemp(join(tmpdir(), 'kete-files-')),
    ]);
    db = createDatabase(made.url);
    await runMigrations(db, [CORE_MIGRATIONS, FILES_MIGRATIONS]);
    files = createFiles({ store: diskStore(dir), room: 1000 });
  });
  afterAll(async () => {
    await db?.end();
    await made?.drop();
    if (dir) await rm(dir, { recursive: true });
  });
  const code = (p: Promise<unknown>) =>
    p.then(
      () => 'ok',
      (e: { code: string }) => e.code,
    );
  const add = (space: string, name = 'a.txt', bytes: Uint8Array = text) =>
    inSpace(db, space, (tx) => files.add(tx, { name, bytes, actor }));

  test('a file is kept, attached, read, and gone once attached nowhere', async () => {
    const file = await add(one, 'note\n../b.md');
    expect(file).toMatchObject({ name: 'note .. b.md', type: 'text/markdown', size: text.length });
    const place = { kind: 'message', id: 'm1' };
    await inSpace(db, one, async (tx) => {
      await files.attach(tx, [file.id], [place, { kind: 'case', id: 'c1' }]);
      await files.attach(tx, [file.id], [place]);
      expect(await files.on(tx, [place])).toMatchObject([{ id: file.id, on: [place] }]);
      expect(await files.isOn(tx, file.id, [{ kind: 'case', id: 'c2' }])).toBe(false);
      expect(await files.text(tx, file.id)).toBe('Bonjour à tous');
      await files.detach(tx, file.id, place);
      expect((await files.get(tx, file.id)).id).toBe(file.id);
      await files.detach(tx, file.id, { kind: 'case', id: 'c1' });
    });
    expect(await code(inSpace(db, one, (tx) => files.bytes(tx, file.id)))).toBe('file_unknown');
    await expect.poll(() => readdir(join(dir, one))).toEqual([]);
  });

  test('another space sees nothing of it, and cannot attach it', async () => {
    const file = await add(one);
    expect(await code(inSpace(db, two, (tx) => files.bytes(tx, file.id)))).toBe('file_unknown');
    expect(
      await code(
        inSpace(db, two, (tx) => files.attach(tx, [file.id], [{ kind: 'case', id: 'x' }])),
      ),
    ).toBe('file_unknown');
  });

  test('nothing empty, too large, or beyond the room of the space', async () => {
    expect(await code(add(two, 'a', new Uint8Array()))).toBe('file_empty');
    expect(await code(add(two, 'a', new Uint8Array(1001)))).toBe('no_room_left');
    expect(await code(add(two, 'a', new Uint8Array(20 * 2 ** 20 + 1)))).toBe('file_too_large');
  });

  test('what was sent and never attached leaves after a day', async () => {
    const space = randomUUID();
    const [kept, left, fresh] = [await add(space), await add(space), await add(space)];
    await inSpace(db, space, (tx) => files.attach(tx, [kept.id], [{ kind: 'case', id: 'c' }]));
    await inSystem(db, async (tx) => {
      await tx.query(`update files set at = now() - interval '2 days' where id = any($1::uuid[])`, [
        [kept.id, left.id],
      ]);
      expect(await files.tidy(tx)).toBe(1);
    });
    await expect.poll(() => readdir(join(dir, space))).toHaveLength(2);
    await inSpace(db, space, (tx) => files.find(tx, [kept.id, fresh.id]));
  });

  test('what a file is comes from its bytes, not from its name', () => {
    const page = typeOf('photo.png', strToU8('<html><script>alert(1)</script>'));
    expect(page).toBe('text/plain');
    expect(typeOf('x.svg', strToU8('<svg onload="x()"/>'))).toBe('text/plain');
    expect(typeOf('x.txt', Uint8Array.of(0x89, 0x50, 0x4e, 0x47))).toBe('image/png');
    expect(typeOf('a.pdf', Uint8Array.of(0, 1, 2))).toBe('application/octet-stream');
    expect(isShown('application/octet-stream')).toBe(false);
    expect(isShown('image/svg+xml')).toBe(false);
  });

  test('the words of a Word and an Excel file', async () => {
    const word = zipSync({
      'word/document.xml': strToU8(
        '<w:p><w:r><w:t>Prix &amp; délai</w:t></w:r></w:p><w:p><w:r><w:t>Deux</w:t></w:r></w:p>',
      ),
    });
    expect(await textOf(typeOf('a.docx', word), word)).toBe('Prix & délai\nDeux');
    const sheet = zipSync({
      'xl/workbook.xml': strToU8('<sheets><sheet name="Mars" sheetId="1"/></sheets>'),
      'xl/sharedStrings.xml': strToU8('<sst><si><t>Nom</t></si></sst>'),
      'xl/worksheets/sheet1.xml': strToU8(
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1"><v>12.5</v></c></row>',
      ),
    });
    expect(await textOf(typeOf('a.xlsx', sheet), sheet)).toBe('# Mars\nNom\t\t12.5');
    expect(await textOf('image/png', word)).toBeNull();
    expect(await textOf('application/pdf', strToU8('%PDF broken'))).toBeNull();
  });

  test('the words of a PDF', async () => {
    const stream = 'BT /F1 18 Tf 20 100 Td (Total 480 euros) Tj ET';
    const objects = [
      '<</Type/Catalog/Pages 2 0 R>>',
      '<</Type/Pages/Kids[3 0 R]/Count 1>>',
      '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
      `<</Length ${stream.length}>>stream\n${stream}\nendstream`,
      '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
    ];
    let body = '%PDF-1.4\n';
    const at = objects.map((o, i) => {
      const start = body.length;
      body += `${i + 1} 0 obj${o}endobj\n`;
      return String(start).padStart(10, '0');
    });
    const end = body.length;
    body += `xref\n0 6\n0000000000 65535 f \n${at.map((a) => `${a} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${end}\n%%EOF`;
    expect(await textOf('application/pdf', strToU8(body))).toBe('[page 1]\nTotal 480 euros');
  });

  test('all that is attached is found again: by what it is, by whom, by its name', async () => {
    const space = randomUUID();
    const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 1);
    const given = [
      await add(space, 'Été.png', png),
      await add(space, 'prix.csv', strToU8('a;b')),
      await add(space, 'note.md', text),
    ];
    await add(space, 'nowhere.txt');
    await inSpace(db, space, (tx) =>
      files.attach(
        tx,
        given.map((f) => f.id),
        [
          { kind: 'case', id: 'c1' },
          { kind: 'message', id: 'm1' },
        ],
      ),
    );
    const names = async (asked: Parameters<Files['list']>[1], at = space) =>
      (await inSpace(db, at, (tx) => files.list(tx, asked))).map((f) => f.name).sort();
    expect(await names({})).toEqual(['note.md', 'prix.csv', 'Été.png']);
    expect(await names({ group: 'image' })).toEqual(['Été.png']);
    expect(await names({ group: 'table' })).toEqual(['prix.csv']);
    expect(await names({ group: 'document' })).toEqual(['note.md']);
    expect(await names({ group: 'media' })).toEqual([]);
    expect(await names({ text: 'ete' })).toEqual(['Été.png']);
    expect(await names({ by: ['someone'] })).toEqual([]);
    expect(await names({}, randomUUID())).toEqual([]);
    const [first] = await inSpace(db, space, (tx) => files.list(tx, { limit: 1 }));
    expect(first!.on).toHaveLength(2);
  });
});
