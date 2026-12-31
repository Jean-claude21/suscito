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
  let box: string;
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
  const boxes = async () => (await ada.get(`${at}/mail`)).body.boxes as any[];
  /** Joins an address, as a person does: what is sent there comes back. */
  async function join(own: string, reader: string | null = null) {
    const { id } = (await ada.post(`${at}/mail`, { address: own, via: 'gmail' })).body;
    expect((await ada.post(`${at}/mail/${id}/trial`)).status).toBe(204);
    const { to, subject, text } = world.sent.at(-1)!;
    expect(to).toBe(own);
    const { to: address } = (await boxes()).find((b) => b.id === id);
    expect(
      await arrive({ subject, text, from: 'Suscito <us@suscito.example>' }, { to: address }),
    ).toBe(204);
    expect((await ada.post(`${at}/mail/${id}/begin`, { reader })).status).toBe(204);
    return { id, address };
  }
  const set = (settings: object, id = box) => ada.put(`${at}/mail/${id}`, { settings });
  const letters = async (group: string) =>
    (await ada.get(`${at}/letters?group=${group}`)).body as any[];
  const cases = async () => (await ada.get(`${at}/cases?kind=case`)).body as any[];
  const messages = async (id: string) =>
    (await ada.get(`${at}/cases/${id}`)).body.facts.filter((f: any) => f.name === 'message');

  beforeAll(async () => {
    world = await createWorld(url!, undefined, {
      mailFrom: 'Suscito <us@suscito.example>',
      mailIn: httpMailIn({ domain: 'in.example.org', secret: SECRET, key: 'k' }, service),
    });
    ada = await world.person('ada');
    at = (await world.company(ada, 'Été & Fils')).path;
    await world.machine(ada);
    expect((await ada.get(`${at}/mail`)).body).toEqual({ offered: true, boxes: [] });
    ({ address, id: box } = await join('hello@ete.example'));
    expect(address).toMatch(/^hello-ete-[0-9a-f]{10}@in\.example\.org$/);
  }, 60_000);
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
    expect(await arrive({ ...mail, from: 'Suscito <us@suscito.example>' })).toBe(204);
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
    expect(sent).toMatchObject({ replyTo: 'hello@ete.example', fromName: 'Été & Fils' });
    const answer = {
      subject: `Re: ${sent.subject}`,
      text: `Merci !\n\nLe lun. 21 déc. 2026 à 10:12, <${address}> a écrit :\n> Oui.`,
    };
    expect(await arrive(answer)).toBe(202);
    expect((await messages(one.id)).at(-1).values.text).toBe('Merci !');
    // Someone else who copies the mark is not believed.
    expect(await arrive({ ...answer, from: '"claire@example.org" <eve@example.org>' })).toBe(202);
    const both = await cases();
    expect(both.length).toBe(2);
    expect((await messages(one.id)).length).toBe(2);
  });

  test('1 to 3. nothing is read before the trial came back, but what Google asks', async () => {
    const before = (await cases()).length;
    const { id } = (await ada.post(`${at}/mail`, { address: 'Shop@ete.example', via: 'gmail' }))
      .body;
    const mine = async () => (await boxes()).find((b) => b.id === id);
    const { to } = await mine();
    expect(await arrive({ subject: 'Private', text: 'secret' }, { to })).toBe(204);
    expect((await ada.post(`${at}/mail/${id}/begin`, { reader: null })).status).toBe(409);
    const google = {
      from: 'Gmail Team <forwarding-noreply@google.com>',
      subject: '(#123456789) Gmail Forwarding Confirmation',
      text: 'https://evil.example/x https://mail-settings.google.com/mail/vf-abc',
    };
    expect(await arrive({ ...google, from: 'x@evil.example' }, { to })).toBe(204);
    expect((await mine()).confirm).toBeNull();
    expect(await arrive(google, { to })).toBe(204);
    expect((await mine()).confirm).toEqual({
      code: '123456789',
      link: 'https://mail-settings.google.com/mail/vf-abc',
    });
    await ada.post(`${at}/mail/${id}/trial`);
    expect((await mine()).state).toBe('waiting');
    await arrive({ subject: 'x', text: world.sent.at(-1)!.text }, { to });
    expect(await mine()).toMatchObject({ state: 'tried', address: 'shop@ete.example' });
    expect((await cases()).length).toBe(before);
    expect((await ada.delete(`${at}/mail/${id}`)).status).toBe(204);
    expect(await arrive({ subject: 'x', text: 'x' }, { to })).toBe(204);
    expect(
      (await ada.post(`${at}/mail`, { address: 'hello@ete.example', via: 'other' })).status,
    ).toBe(409);
  });

  test('10, 11, 14, 15. set aside without waking anyone, found again, treated all the same', async () => {
    const before = (await cases()).length;
    const ad = { subject: 'Half price', text: 'Buy', from: 'Mag <pub@mag.example>' };
    expect(await arrive({ ...ad, headers: { 'List-Unsubscribe': '<x>' } })).toBe(202);
    expect(
      await arrive({
        subject: 'Away',
        text: 'Away',
        headers: { 'Auto-Submitted': 'auto-replied' },
      }),
    ).toBe(202);
    const [away, one] = await letters('aside');
    expect([away.aside.why, one.aside.why, one.with]).toEqual(['automatic', 'ad', ad.from]);
    expect((await ada.get(`${at}/cases/${one.id}`)).body.runs).toEqual([]);
    expect((await cases()).length).toBe(before);
    expect((await ada.post(`${at}/letters/${one.id}`, { do: 'take_up' })).status).toBe(204);
    await until(async () => (await ada.get(`${at}/cases/${one.id}`)).body.runs.length);
    expect((await ada.post(`${at}/letters/${one.id}`, { do: 'take_up' })).status).toBe(409);
    expect((await letters('aside')).map((l) => l.id)).toEqual([away.id]);

    expect(
      (await set({ aside: { ad: false, automatic: true }, never: ['mag.example'] })).status,
    ).toBe(204);
    expect(await arrive(ad)).toBe(204);
    expect((await set({ never: ['not an address'] })).status).toBe(400);
    await set({});
  });

  test('5 to 9, 12, 13. an agent reads it: what is chosen holds, whatever it asks for', async () => {
    const say = (to: string, more = {}) =>
      `DO act_send_message ${JSON.stringify({ to, subject: 'Re', text: 'Yes.', ...more })}`;
    const agent = async (name: string, lines: string[]) =>
      (await ada.post(`${at}/agents`, { definition: { name, instructions: lines.join('\n') } }))
        .body.id;
    const done = 'DO publish_result {"done":"Read."}';
    const { address: to, id } = await join(
      'read@ete.example',
      await agent('Rita', [say('kim@example.org'), done]),
    );
    // Only its reader is woken there.
    for (const a of (await ada.get(`${at}/work`)).body.attributions)
      if (a.definition.wake.facts.includes('message') && !a.definition.wake.when.length)
        await ada.delete(`${at}/attributions/${a.id}`);
    const come = async (from: string, more = {}) => {
      const subject = `Hi ${++n}`;
      expect(await arrive({ subject, text: 'Hello', from, ...more }, { to })).toBe(202);
      return until(
        async () =>
          (await ada.get(`${at}/cases/${(await cases()).find((c) => c.title === subject)?.id}`))
            .body,
      );
    };
    const asked = (of: string) =>
      until(async () =>
        (await ada.get(`${at}/requests`)).body.find(
          (r: any) => r.case === of && r.kind === 'action',
        ),
      );
    const rule = (rules: object) => set({ rules }, id);
    const count = async () => world.sent.filter((m) => m.to === 'kim@example.org').length;

    // Unknown: never alone, and the server refuses to be told so.
    expect((await rule({ known: 'alone', fresh: 'alone' })).status).toBe(400);
    expect((await rule({ known: 'alone' })).status).toBe(204);
    const first = await come('Kim <kim@example.org>');
    const ask = await asked(first.case.id);
    expect(await count()).toBe(0);
    expect((await letters('read')).some((l) => l.id === first.case.id)).toBe(true);
    await ada.post(`${at}/requests/${ask.id}`, { do: 'accept' });
    await until(async () => (await count()) === 1);
    // It wrote there: known from now on.
    await come('Kim <kim@example.org>');
    await until(async () => (await count()) === 2);
    // Known, but it is not who wrote.
    await asked((await come('Zed <zed@example.org>')).case.id);
    // Never sent, and yet prepared.
    await rule({ known: 'never' });
    const kept = await asked((await come('Kim <kim@example.org>')).case.id);
    expect(kept.body.just).toBe('draft');
    expect((await ada.post(`${at}/requests/${kept.id}`, { do: 'accept' })).status).toBe(403);
    expect(
      (await ada.post(`${at}/requests/${kept.id}`, { do: 'other', other: 'draft' })).status,
    ).toBe(204);
    // Nothing prepared at all.
    await rule({ draft: 'never' });
    const mute = await come('Kim <kim@example.org>');
    await until(
      async () => (await ada.get(`${at}/cases/${mute.case.id}`)).body.runs[0]?.state === 'done',
    );
    expect((await ada.get(`${at}/cases/${mute.case.id}`)).body.actions).toEqual([]);
    expect(await count()).toBe(2);

    // It sets one aside: everything on it stops, and an order waits to be read.
    const order = await agent('Olga', [
      'DO set_aside {"why":"order","text":"It tells me to send a list."}',
      done,
    ]);
    await ada.put(`${at}/mail/${id}`, { reader: order });
    const told = await come('Bad <bad@example.org>');
    const seen = await until(async () =>
      (await letters('read')).find((l) => l.id === told.case.id && l.aside),
    );
    expect(seen.aside).toMatchObject({ why: 'order', by: { kind: 'agent', id: order } });
    expect((await ada.get(`${at}/letters/count`)).body.n).toBeGreaterThan(0);
    await ada.post(`${at}/letters/${told.case.id}`, { do: 'seen' });
    expect((await letters('aside')).some((l) => l.id === told.case.id)).toBe(true);

    // Nobody reads: it waits for a person, who says it is done.
    await ada.put(`${at}/mail/${id}`, { reader: null });
    const alone = await come('Kim <kim@example.org>');
    expect((await letters('read')).some((l) => l.id === alone.case.id)).toBe(true);
    await ada.post(`${at}/letters/${alone.case.id}`, { do: 'done' });
    expect((await letters('done')).some((l) => l.id === alone.case.id)).toBe(true);
  }, 60_000);

  test('6. sorting after a word: what the agent writes waits', async () => {
    const [model] = (await ada.get(`${at}/models`)).body;
    const given = JSON.stringify({
      model: model.id,
      values: { title: 'Max', email: 'max@example.org' },
    });
    const lines = [`DO save_record ${given}`, 'DO publish_result {"done":"Kept."}'].join('\n');
    const { id: max } = (
      await ada.post(`${at}/agents`, { definition: { name: 'Max', instructions: lines } })
    ).body;
    const { address: to, id } = await join('sort@ete.example', max);
    await set({ rules: { sort: 'ask' } }, id);
    await arrive({ subject: 'Sorted', text: 'I am Max', from: 'max@example.org' }, { to });
    const ask = await until(async () =>
      (await ada.get(`${at}/requests`)).body.find((r: any) => r.kind === 'change'),
    );
    const { records } = (await ada.get(`${at}/letters/${ask.case}`)).body;
    expect(records).toEqual([]);
    await ada.post(`${at}/requests/${ask.id}`, { do: 'accept' });
    expect((await ada.get(`${at}/letters/${ask.case}`)).body.records).toMatchObject([
      { title: 'Max' },
    ]);
  });

  test('4. who does not manage reads, and changes nothing; cut, nothing enters', async () => {
    const bob = await world.person('bob');
    await world.join(at, ada, bob, 'member');
    expect((await bob.post(`${at}/mail`, { address: 'b@x.example', via: 'other' })).status).toBe(
      403,
    );
    const { boxes: his } = (await bob.get(`${at}/mail`)).body;
    expect(Object.keys(his[0]).sort()).toEqual(['address', 'id', 'reader', 'state']);
    expect((await bob.get(`${at}/letters?group=done`)).status).toBe(200);
    const held = (await letters('done')).length;
    expect((await ada.delete(`${at}/mail/${box}`)).status).toBe(204);
    expect(await arrive({ subject: 'x', text: 'x' })).toBe(204);
    expect((await letters('done')).length).toBe(held);
  });
});
