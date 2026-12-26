import { testDatabaseUrl } from '@kete/testing';
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { textOf, withoutQuoted } from '../src/features/messages/mail.ts';
import { httpMailIn } from '../src/platform/mail-in.ts';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();
const SECRET = `whsec_${Buffer.alloc(24, 's').toString('base64')}`;
/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */

describe('reading an e-mail', () => {
  test('what is quoted at the end goes, whatever the language; the rest stays', () => {
    const quoted = '> Bonjour,\n>\n> À lundi.';
    const says = (intro: string) => `C’est noté.\n\nPaul\n\n${intro}\n${quoted}\n`;
    for (const intro of [
      'Le lun. 21 déc. 2026 à 10:12, Nora <nora@example.org> a écrit :',
      'On Mon, Dec 21, 2026 at 10:12 AM Nora\n<nora@example.org> wrote:',
      'Am 21.12.2026 um 10:12 schrieb Nora:',
    ])
      expect(withoutQuoted(says(intro))).toBe('C’est noté.\n\nPaul');
    expect(withoutQuoted('> cité\n\nMa réponse dessous')).toBe('> cité\n\nMa réponse dessous');
    expect(withoutQuoted(quoted)).toBe(quoted);
    expect(withoutQuoted('Voici la liste :\n- un')).toBe('Voici la liste :\n- un');
  });
  test('written in HTML only, it is read as text', () => {
    const html =
      '<style>p{}</style><script>x()</script><p>Bonjour,</p><p>Voir <a href="https://a.example/x">ici</a><img src="https://t.example/p.gif"></p>';
    const text = textOf({ text: '', html });
    expect(text).toMatch(/^Bonjour,\n\nVoir ici \[https:\/\/a\.example\/x\]$/);
  });
});

describe.skipIf(!url)('mail in', () => {
  let world: World;
  let ada: Person;
  let at: string;
  let address: string;
  /** What the service holds, by its own id. */
  const held = new Map<string, any>();
  const bytes = new Map<string, Uint8Array<ArrayBuffer>>();
  const service = ((input: string) => {
    const [, id, files] = /receiving\/([^/]+)(\/attachments)?$/.exec(input) ?? [];
    if (!id) return Promise.resolve(new Response(bytes.get(input)));
    const mail = held.get(id);
    const list = (mail?.attachments ?? []) as { filename: string }[];
    return Promise.resolve(
      files
        ? Response.json({
            data: list.map((f) => ({
              size: 5,
              download_url: `https://cdn.example/${f.filename}`,
              ...f,
            })),
          })
        : mail
          ? Response.json(mail)
          : new Response('', { status: 404 }),
    );
  }) as unknown as typeof fetch;
  let n = 0;
  async function arrive(mail: object, more: { to?: string; at?: number; sign?: string } = {}) {
    const id = `mail-${++n}`;
    held.set(id, { from: 'Claire <claire@example.org>', message_id: `<${id}@x>`, ...mail });
    const body = JSON.stringify({
      type: 'email.received',
      data: { email_id: id, to: [more.to ?? address] },
    });
    const when = String(more.at ?? Math.floor(Date.now() / 1000));
    const key = Buffer.from((more.sign ?? SECRET).slice(6), 'base64');
    const signed = createHmac('sha256', key).update(`${id}.${when}.${body}`).digest('base64');
    const headers = {
      'svix-id': id,
      'svix-timestamp': when,
      'svix-signature': `v1,AAAA v1,${signed}`,
    };
    return (await fetch(`${world.url}/in/mail`, { method: 'POST', headers, body })).status;
  }
  const cases = async () => (await ada.get(`${at}/cases?kind=case`)).body as any[];
  const messages = async (id: string) =>
    (await ada.get(`${at}/cases/${id}`)).body.facts.filter((f: any) => f.name === 'message');

  beforeAll(async () => {
    world = await createWorld(url!, undefined, {
      mailIn: httpMailIn({ domain: 'in.example.org', secret: SECRET, key: 'k' }, service),
    });
    ada = await world.person('ada');
    at = (await world.company(ada, 'Été & Fils')).path;
    await world.machine(ada);
    expect((await ada.get(`${at}/mail`)).body).toEqual({ offered: true, address: null });
    address = (await ada.post(`${at}/mail`)).body.address;
    expect(address).toMatch(/^ete-fils-[0-9a-f]{10}@in\.example\.org$/);
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('it enters with its text and what it carries, once', async () => {
    bytes.set('https://cdn.example/plan.txt', new TextEncoder().encode('plan!'));
    const mail = {
      subject: 'Une question',
      text: 'Bonjour, êtes-vous ouverts lundi ?',
      message_id: '<same@x>',
      attachments: [{ filename: 'plan.txt' }, { filename: 'huge.zip', size: 50 * 2 ** 20 }],
    };
    expect(await arrive(mail, { to: `"Été" <${address.toUpperCase()}>` })).toBe(202);
    expect(await arrive(mail)).toBe(202);
    const [one, ...others] = await cases();
    expect([one.title, others.length]).toEqual(['Une question', 0]);
    const [said] = await messages(one.id);
    expect(said.values).toMatchObject({
      from: 'Claire <claire@example.org>',
      text: 'Bonjour, êtes-vous ouverts lundi ?',
      files_left_out: ['huge.zip'],
    });
    expect(said.values.files).toHaveLength(1);
    const { files } = (await ada.get(`${at}/cases/${one.id}`)).body;
    expect(files.map((f: any) => f.name)).toEqual(['plan.txt']);
  });

  test('without the right signature, or too late, nothing enters', async () => {
    const before = (await cases()).length;
    const mail = { subject: 'x', text: 'x' };
    const other = `whsec_${Buffer.alloc(24, 'z').toString('base64')}`;
    expect(await arrive(mail, { sign: other })).toBe(404);
    expect(await arrive(mail, { at: Math.floor(Date.now() / 1000) - 3600 })).toBe(404);
    expect((await fetch(`${world.url}/in/mail`, { method: 'POST', body: '{}' })).status).toBe(404);
    expect(await arrive(mail, { to: 'nobody-0000000000@in.example.org' })).toBe(204);
    expect(await arrive(mail, { to: address.replace('in.', 'elsewhere.') })).toBe(204);
    for (const headers of [{ 'Auto-Submitted': 'auto-replied' }, { Precedence: 'bulk' }])
      expect(await arrive({ ...mail, headers })).toBe(204);
    expect(await arrive({ ...mail, from: 'MAILER-DAEMON@example.org' })).toBe(204);
    expect((await cases()).length).toBe(before);
  });

  test('what leaves says where to answer, and the answer comes back to its case', async () => {
    const [one] = await cases();
    // Nora understood it, Paul asks to answer, and a person says yes.
    const ask = await until(async () =>
      (await ada.get(`${at}/requests`)).body.find((r: any) => r.kind === 'action'),
    );
    expect((await ada.post(`${at}/requests/${ask.id}`, { do: 'accept' })).status).toBe(204);
    await until(async () => world.sent.at(-1)?.subject.includes('Une question'));
    const sent = world.sent.at(-1)!;
    expect(sent.replyTo).toBe(address);
    const answer = {
      subject: `Re: ${sent.subject}`,
      text: `Merci !\n\nLe lun. 21 déc. 2026 à 10:12, <${address}> a écrit :\n> Oui.`,
    };
    expect(await arrive(answer)).toBe(202);
    expect((await messages(one.id)).at(-1).values.text).toBe('Merci !');
    // Someone else who copies the mark is not believed.
    expect(await arrive({ ...answer, from: 'Eve <eve@example.org>' })).toBe(202);
    const both = await cases();
    expect(both.length).toBe(2);
    expect((await messages(one.id)).length).toBe(2);
  });

  test('another address closes the one before; only who manages may', async () => {
    const bob = await world.person('bob');
    await world.join(at, ada, bob, 'member');
    expect((await bob.post(`${at}/mail`)).status).toBe(403);
    expect((await bob.get(`${at}/mail`)).body.address).toBe(address);
    const old = address;
    address = (await ada.post(`${at}/mail`)).body.address;
    const before = (await cases()).length;
    expect(await arrive({ subject: 'x', text: 'x' }, { to: old })).toBe(204);
    expect((await ada.delete(`${at}/mail`)).status).toBe(204);
    expect(await arrive({ subject: 'x', text: 'x' })).toBe(204);
    expect((await cases()).length).toBe(before);
  });
});
