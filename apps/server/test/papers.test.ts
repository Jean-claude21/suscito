import { testDatabaseUrl } from '@kete/testing';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { inSystem } from '@kete/core';
import { textOf } from '@kete/files';
import { named } from '../src/platform/mail.ts';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();
/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
describe.skipIf(!url)('documents', () => {
  let world: World;
  let ada: Person;
  let bob: Person;
  let cyd: Person;
  let eve: Person;
  let at: string;
  let zoe: string;
  let sale: string;
  let bare: string;
  const [people, sales, notes] = [randomUUID(), randomUUID(), randomUUID()];
  const code = (a: any) => [a.status, a.body?.error?.code];
  const write = (who: Person, ...ops: object[]) => who.post(`${at}/changes`, { ops });
  const paper = {
    title: 'Offer',
    to: 'who',
    fields: ['day', 'address', 'lines', 'net', 'vat', 'due', 'remarks'],
    end: 'Thank you.',
    sign: 'Agreed',
  };
  const pdf = async (who: Person, path: string) => {
    const answer = await fetch(world.url + path, { headers: { cookie: who.jar } });
    if (!answer.ok) return { status: answer.status, text: '' };
    const bytes = new Uint8Array(await answer.arrayBuffer());
    const text = ((await textOf('application/pdf', bytes)) ?? '').replace(/\s+/g, ' ');
    return { status: 200, text, bytes, name: answer.headers.get('content-disposition') };
  };
  const mail = (more: object = {}) => ({
    id: randomUUID(),
    to: 'zoe@example.org',
    subject: 'Offer',
    text: 'Here it is.',
    ...more,
  });
  const asks = async (id: string, tool: string, input: object) => {
    const talk = await ada.post(`${at}/talks`, {
      with: [{ kind: 'agent', id }],
      text: `USE ${tool} ${JSON.stringify(input)}`,
    });
    return until(async () => {
      const { body } = await ada.get(`${at}/cases/${talk.body.id}`);
      return body.messages?.length === 2 && body;
    });
  };
  const agent = async (name: string, access: object) =>
    (await ada.post(`${at}/agents`, { definition: { name, access } })).body.id as string;

  beforeAll(async () => {
    world = await createWorld(url!);
    [ada, bob, cyd, eve] = await Promise.all([
      world.person('ada'),
      world.person('bob'),
      world.person('cyd'),
      world.person('eve'),
    ]);
    at = `/v1/c/${(await ada.post('/v1/companies', { name: 'Home Ltd' })).body.id}`;
    await world.join(at, ada, bob, 'member');
    await world.join(at, ada, cyd, 'reader');
    const title = { kind: 'text', key: 'title', label: 'Name' };
    const money = (key: string, label: string, calc?: object) => ({
      kind: 'money',
      key,
      label,
      currency: 'EUR',
      ...(calc && { calc }),
    });
    const { status, body } = await write(
      ada,
      {
        kind: 'model.create',
        id: people,
        name: 'People',
        fields: [title, { kind: 'text', key: 'email', label: 'E-mail', format: 'email' }],
      },
      { kind: 'model.create', id: notes, name: 'Notes', fields: [title] },
      {
        kind: 'model.create',
        id: sales,
        name: 'Sales',
        fields: [
          title,
          { kind: 'link', key: 'who', label: 'Who', model: people },
          { kind: 'date', key: 'day', label: 'Date' },
          { kind: 'text', key: 'address', label: 'Address' },
          { kind: 'text', key: 'remarks', label: 'Remarks', long: true },
          {
            kind: 'lines',
            key: 'lines',
            label: 'Lines',
            columns: [
              { kind: 'text', key: 'what', label: 'What' },
              { kind: 'number', key: 'n', label: 'Number' },
              { kind: 'money', key: 'each', label: 'Each', currency: 'EUR' },
              {
                kind: 'money',
                key: 'sum',
                label: 'Sum',
                currency: 'EUR',
                calc: { do: 'multiply', of: ['n', 'each'] },
              },
            ],
          },
          money('net', 'Net', { sum: 'lines', of: 'sum' }),
          money('vat', 'Tax', { do: 'multiply', of: ['net', 0.2] }),
          money('due', 'To pay', { do: 'add', of: ['net', 'vat'] }),
        ],
      },
    );
    expect([status, body.error]).toEqual([200, undefined]);
    const make = async (model: string, values: object) => {
      const made = await write(ada, { kind: 'record.create', model, values });
      expect([made.status, made.body.error]).toEqual([200, undefined]);
      return made.body.effects[0].id as string;
    };
    zoe = await make(people, { title: 'Zoé Lefèvre', email: 'zoe@example.org' });
    sale = await make(sales, {
      title: 'Oak table',
      who: zoe,
      day: '2026-03-04',
      address: 'Secret street',
      remarks: '# First\n\n- one\n- two',
      lines: [
        { what: 'Table', n: 3, each: { amount: '10.05', currency: 'EUR' } },
        { what: 'Chair', n: 1, each: { amount: '1204.35', currency: 'EUR' } },
      ],
    });
    bare = await make(notes, { title: 'A note' });
    await world.machine(ada);
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('9. a table without a model has no document', async () => {
    expect((await ada.get(`${at}/papers`)).body).toMatchObject({ papers: {}, company: 'Home Ltd' });
    expect(code(await ada.post(`${at}/records/${sale}/paper`))).toEqual([404, 'no_paper']);
    const first = (await ada.get(`${at}/papers/${sales}/first`)).body;
    expect(first).toMatchObject({ title: 'Sales', to: 'who' });
    expect(first.fields).toEqual(['day', 'address', 'remarks', 'lines', 'net', 'vat', 'due']);
  });

  test('8. only who manages chooses them; a field that is not there is refused', async () => {
    for (const who of [bob, cyd]) {
      expect(code(await who.put(`${at}/papers/${sales}`, { paper }))).toEqual([403, 'not_allowed']);
      expect(code(await who.put(`${at}/papers/head`, {}))).toEqual([403, 'not_allowed']);
      expect(code(await who.post(`${at}/records/${sale}/paper`, { paper }))[0]).toBe(403);
    }
    const wrong = { ...paper, fields: ['nothing'] };
    expect(code(await ada.put(`${at}/papers/${sales}`, { paper: wrong }))[0]).toBe(400);
    // Seen before it is kept.
    const draft = await ada.post(`${at}/records/${sale}/paper`, { paper });
    expect(draft.body.pages).toHaveLength(1);
    expect((await ada.get(`${at}/papers`)).body.papers).toEqual({});
    expect((await ada.put(`${at}/papers/${sales}`, { paper })).status).toBe(204);
    expect((await eve.get(`${at}/papers`)).status).toBeGreaterThanOrEqual(403);
    expect((await eve.post(`${at}/records/${sale}/paper`)).status).toBeGreaterThanOrEqual(403);
  });

  test('2, 4. what the PDF says is what the record says, and what the screen draws', async () => {
    const { body } = await ada.post(`${at}/records/${sale}/paper`);
    expect(body).toMatchObject({
      name: 'Offer Oak table.pdf',
      email: 'zoe@example.org',
      sends: true,
      unwritten: [],
      sent: [],
    });
    const { text, name } = await pdf(cyd, `${at}/records/${sale}/paper.pdf`);
    expect(name).toContain('Oak%20table.pdf');
    const { values } = (await ada.get(`${at}/records/${sale}`)).body;
    expect([values.net.amount, values.vat.amount, values.due.amount].map(Number)).toEqual([
      1234.5, 246.9, 1481.4,
    ]);
    for (const said of ['Home Ltd', 'Zoé Lefèvre', '€30.15', '€1,234.50', '€246.90', '€1,481.40'])
      expect(text).toContain(said);
    for (const m of body.pages[0]) if (m.is === 'text') expect(text).toContain(m.text.trim());
  });

  test('5. the head changes them all; what is not a picture is no logo', async () => {
    const fake = await ada.send(at, 'logo.png', 'not a picture');
    const head = { name: 'Maison', color: '#aa3300', foot: 'RCS 123', lang: 'fr' };
    const no = await ada.put(`${at}/papers/head`, { ...head, logo: fake.body.id });
    expect(code(no)).toEqual([422, 'not_a_picture']);
    const png = await readFile(join(import.meta.dirname, '../../web/public/icons/192.png'));
    const logo = (await ada.send(at, 'logo.png', new Uint8Array(png))).body.id as string;
    expect((await ada.put(`${at}/papers/head`, { ...head, logo })).status).toBe(204);
    const { body } = await bob.post(`${at}/records/${sale}/paper`);
    expect(body.logo).toBe(logo);
    expect(body.pages[0].some((m: any) => m.is === 'logo')).toBe(true);
    const { text } = await pdf(ada, `${at}/records/${sale}/paper.pdf`);
    for (const said of ['Maison', 'RCS 123', '4 mars 2026', 'Pour']) expect(text).toContain(said);
    expect(text).toMatch(/1 481,40 €/);
    // Taken off, it is gone.
    expect((await ada.put(`${at}/papers/head`, head)).status).toBe(204);
    expect((await ada.get(`${at}/files/${logo}`)).status).toBe(404);
  });

  test('6. sent with its PDF, once, and kept as it was', async () => {
    const before = world.sent.length;
    const one = mail();
    const both = await Promise.all(
      [1, 2].map(() => bob.post(`${at}/records/${sale}/paper/send`, one)),
    );
    expect(both.map((a) => a.status)).toEqual([200, 200]);
    const again = await bob.post(`${at}/records/${sale}/paper/send`, one);
    expect(again.body.state).toBe('done');
    const left = world.sent.slice(before);
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({
      to: 'zoe@example.org',
      fromName: 'Maison',
      replyTo: bob.email,
    });
    const joined = left[0]!.files![0]!;
    expect(joined.name).toBe('Offer Oak table.pdf');
    expect(await textOf('application/pdf', joined.bytes)).toContain('Oak table');
    const change = { kind: 'record.update', record: sale, values: { title: 'Pine table' } };
    expect((await write(ada, change)).status).toBe(200);
    const { sent } = (await cyd.post(`${at}/records/${sale}/paper`)).body;
    expect(sent).toMatchObject([{ id: one.id, to: one.to, by: bob.id, state: 'done', open: true }]);
    const kept = await pdf(cyd, `${at}/papers/sent/${one.id}`);
    expect(kept.text).toContain('Oak table');
    // Its file has no other address than its own, and is in no list.
    const { rows } = await inSystem(world.db, (tx) =>
      tx.query(
        `select f.id from files f join file_places p on p.file_id = f.id where p.on_kind = 'paper'`,
      ),
    );
    for (const { id } of rows as { id: string }[])
      expect((await ada.get(`${at}/files/${id}`)).status).toBe(404);
    expect(JSON.stringify((await ada.get(`${at}/files`)).body)).not.toContain('Offer');
  });

  test('8. who only reads downloads and does not send; a closed page closes what left', async () => {
    const send = (who: Person, more = {}) =>
      who.post(`${at}/records/${sale}/paper/send`, mail(more));
    expect(code(await send(cyd))).toEqual([403, 'not_allowed']);
    expect(code(await send(bob, { to: 'nobody' }))[0]).toBe(400);
    const right = (page: string, level: string | null) =>
      ada.put(`${at}/rights`, { who: { kind: 'one', id: bob.id }, page, level });
    // He may not see whom it is for: neither their name now, nor what left for them.
    expect((await right(people, 'none')).status).toBeLessThan(300);
    const { body } = await bob.post(`${at}/records/${sale}/paper`);
    expect(JSON.stringify(body)).not.toMatch(/Zoé|zoe@/);
    expect(body.sent[0]).toMatchObject({ open: false, to: '' });
    expect((await pdf(bob, `${at}/papers/sent/${body.sent[0].id}`)).status).toBe(403);
    await right(people, null);
  });

  test('no more than thirty an hour, and one that was refused says so', async () => {
    await inSystem(world.db, (tx) =>
      tx.query(
        `insert into sent_papers (id, space_id, record_id, name, recipient, subject, shows, sent_by)
       select gen_random_uuid(), $1, $2, 'x', 'x', 'x', '{}', $3 from generate_series(1, 29)`,
        [at.split('/').at(-1), bare, bob.id],
      ),
    );
    const send = () => bob.post(`${at}/records/${sale}/paper/send`, mail());
    expect(code(await send())).toEqual([429, 'too_many_sent']);
  });

  test('7. an agent makes it and joins it; a person sees it, then it leaves with it', async () => {
    const nora = await agent('Nora', { level: 'write' });
    const made = await asks(nora, 'make_document', { record: sale });
    const said = JSON.parse(made.messages[1].text);
    expect(said).toMatchObject({ name: 'Offer Pine table.pdf', for: 'zoe@example.org' });
    expect(made.files[0]).toMatchObject({ id: said.file, type: 'application/pdf' });
    expect((await asks(nora, 'make_document', { record: bare })).messages[1].text).toContain(
      'Sales',
    );

    // It sends what this matter holds, and nothing else.
    const talk = made.id ?? made.case?.id;
    const input = { to: 'zoe@example.org', subject: 'Offer', text: 'Here.', files: [said.file] };
    const elsewhere = await asks(nora, 'act_send_message', input);
    expect(elsewhere.messages[1].text).toContain('not the id of a file');
    await ada.post(`${at}/cases/${talk}/say`, {
      text: `USE act_send_message ${JSON.stringify(input)}`,
    });
    const ask = await until(async () => {
      const { body } = await ada.get(`${at}/cases/${talk}`);
      return body.requests?.find((r: any) => r.kind === 'action');
    });
    expect(ask.body.values.files).toEqual([said.file]);
    // Nobody adds another file while correcting it.
    const other = (await ada.send(at, 'x.txt', 'x')).body.id;
    const forged = { do: 'accept', values: { files: [other] } };
    expect((await ada.post(`${at}/requests/${ask.id}`, forged)).status).toBe(400);
    const before = world.sent.length;
    expect((await ada.post(`${at}/requests/${ask.id}`, { do: 'accept' })).status).toBe(204);
    await until(async () => world.sent.length > before);
    expect(world.sent.at(-1)!.files![0]!.name).toBe('Offer Pine table.pdf');
  }, 40_000);

  test('8. a field hidden from an agent is not in the document it makes', async () => {
    const ivy = await agent('Ivy', {
      level: 'read',
      models: { [sales]: { hidden: ['address', 'who'] } },
    });
    const made = await asks(ivy, 'make_document', { record: sale });
    const { file } = JSON.parse(made.messages[1].text);
    const { text } = await pdf(ada, `${at}/files/${file}`);
    expect(text).toContain('Pine table');
    expect(text).not.toMatch(/Secret street|Zoé/);
  }, 20_000);

  test('a name written before the address can add nothing to it', () => {
    expect(named('Suscito <a@b.c>', 'Été "x" <e@f.g>,\n')).toBe('"Été x e f.g" <a@b.c>');
    expect(named('a@b.c')).toBe('a@b.c');
  });
});
