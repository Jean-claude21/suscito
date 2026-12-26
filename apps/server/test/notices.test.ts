import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { inSystem } from '@kete/core';
import { createTestDevice, type TestDevice, testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { roomBody, roomKind } from '../src/features/notices/index.ts';
import { createWorld, until, type World } from './world.ts';

const url = testDatabaseUrl();
const ALL = { decision: ['device', 'mail', 'room'], briefing: ['device', 'mail', 'room'] };

test('a room is known by its address, and told in its own shape', () => {
  const kind = (to: string) => roomKind(new URL(to));
  expect(kind('https://hooks.slack.com/services/T/B/x')).toBe('slack');
  expect(kind('https://discord.com/api/webhooks/1/x')).toBe('discord');
  expect(kind('https://firm.webhook.office.com/webhookb2/x')).toBe('teams');
  expect(kind('https://chat.googleapis.com/v1/spaces/A/messages?key=x')).toBe('google-chat');
  expect(kind('https://hooks.slack.com.example.org/x')).toBe('other');
  const news = { title: 'A <!channel>', text: 'B & C', url: 'https://a.example/x', open: 'Open' };
  expect(roomBody('slack', news)).toEqual({
    text: '*A &lt;!channel&gt;*\nB &amp; C\n<https://a.example/x|Open>',
  });
  expect(roomBody('discord', news)).toMatchObject({ allowed_mentions: { parse: [] } });
  expect(JSON.stringify(roomBody('teams', news))).toContain('Action.OpenUrl');
  expect(roomBody('other', news)).toEqual({ title: news.title, text: news.text, url: news.url });
});

describe.skipIf(!url)('told where and when one wants', () => {
  let world: World;
  let ada: Awaited<ReturnType<World['person']>>;
  let bob: typeof ada;
  let home: Awaited<ReturnType<World['company']>>;
  let phone: TestDevice;
  let http: Server;
  const room = { url: '', answers: 200, got: [] as { title: string; text: string; url: string }[] };
  const mails = () => world.sent.filter((m) => !/invit/i.test(m.subject) && m.to === ada.email);
  let before = { room: 0, phone: 0, mails: 0 };
  const since = () => ({
    room: room.got.slice(before.room),
    phone: phone.got.slice(before.phone).map((g) => g.notice),
    mails: mails().slice(before.mails),
  });
  const counts = () => {
    const now = since();
    return [now.phone.length, now.room.length, now.mails.length];
  };
  const set = (wishes: object, hours: object | null = null) =>
    ada.post('/v1/me/notices', { wishes: { ...ALL, message: ['device'], ...wishes }, hours });
  /** A decision for Ada, once it is there and told. */
  const asked = async (subject: string) => {
    const open = async () => (await ada.get(`${home.path}/requests`)).body as { id: string }[];
    const had = (await open()).map((r) => r.id);
    await bob.post(`${home.path}/messages`, { from: 'zoe@example.org', subject, text: 'Hello' });
    const id = await until(async () => (await open()).find((r) => !had.includes(r.id))?.id);
    await world.engine.settle();
    return id;
  };
  /** Now, as the clock of someone in this zone shows it. */
  const clock = (zone = 'Europe/Paris') => {
    const [day, hour] = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      weekday: 'short',
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date())
      .filter((p) => p.type !== 'literal')
      .map((p) => p.value) as [string, string];
    return {
      hour: Number(hour),
      day: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(day) + 1,
    };
  };
  const every = [1, 2, 3, 4, 5, 6, 7];
  const closed = () => {
    const { hour } = clock();
    return { from: (hour + 3) % 24, to: (hour + 4) % 24, days: every };
  };
  const held = async () =>
    (
      await inSystem(world.db, (tx) =>
        tx.query<{ due: Date }>('select due_at as due from notices_held'),
      )
    ).rows;

  beforeAll(async () => {
    http = createServer((request, answer) => {
      let body = '';
      request.on('data', (p) => (body += p));
      request.on('end', () => {
        if (room.answers === 200) room.got.push(JSON.parse(body));
        answer.writeHead(room.answers).end('ok');
      });
    });
    await new Promise<void>((ok) => http.listen(0, '127.0.0.1', ok));
    room.url = `http://127.0.0.1:${(http.address() as AddressInfo).port}/secret-room`;
    world = await createWorld(url!);
    ada = await world.person('ada', 'fr');
    bob = await world.person('bob');
    home = await world.company(ada);
    await world.join(home.path, ada, bob, 'member');
    await world.machine(ada);
    phone = await createTestDevice();
  });
  afterAll(async () => {
    http?.close();
    await phone?.stop();
    await world?.stop();
    expect(world?.errors.filter((e) => !/^room /.test(e))).toEqual([]);
  });
  beforeEach(() => {
    before = { room: room.got.length, phone: phone.got.length, mails: mails().length };
  });

  test('1. nothing chosen: an e-mail, as before', async () => {
    const { body } = await ada.get('/v1/me/notices');
    expect(body).toEqual({ wishes: { ...ALL, message: ['device'] }, hours: null, room: null });
    await asked('One');
    expect(counts()).toEqual([0, 0, 1]);
    expect(since().mails[0]!.subject).toBe('Company\u00a0: une décision vous attend');
  });

  test('2 and 7. a room is kept once it took a first word, and its address is never shown', async () => {
    room.answers = 404;
    expect((await ada.post('/v1/me/room', { url: room.url })).status).toBe(422);
    expect((await ada.post('/v1/me/room', { url: 'ftp://a.example/x' })).status).toBe(400);
    expect((await ada.get('/v1/me/notices')).body.room).toBeNull();
    room.answers = 200;
    expect((await ada.post('/v1/me/room', { url: room.url, name: 'Equipe' })).status).toBe(204);
    expect(since().room).toEqual([
      { title: 'C’est prêt', text: 'Suscito vous préviendra ici.', url: `${world.url}/` },
    ]);
    const { body } = await ada.get('/v1/me/notices');
    expect(body.room).toEqual({ kind: 'other', name: 'Equipe', failed: false });
    expect(JSON.stringify(body)).not.toContain('secret-room');
    const { rows } = await inSystem(world.db, (tx) => tx.query('select * from notice_wishes'));
    expect(JSON.stringify(rows)).not.toContain('secret-room');
    await bob.delete('/v1/me/room');
    expect((await ada.get('/v1/me/notices')).body.room).not.toBeNull();
    expect((await bob.get('/v1/me/notices')).body.room).toBeNull();
  });

  test('3. a decision goes to the room; if it fails, by e-mail, and it is said', async () => {
    const id = await asked('Two');
    expect(counts()).toEqual([0, 1, 0]);
    expect(since().room[0]).toEqual({
      title: 'Company\u00a0: une décision vous attend',
      text: 'zoe@example.org · Re: Two',
      url: `${world.url}/c/${home.id}/requests/${id}`,
    });
    room.answers = 410;
    await asked('Three');
    expect(counts()).toEqual([0, 1, 1]);
    expect((await ada.get('/v1/me/notices')).body.room.failed).toBe(true);
    room.answers = 200;
    await asked('Four');
    expect((await ada.get('/v1/me/notices')).body.room.failed).toBe(false);
  });

  test('4. each kind goes where it was told to', async () => {
    await ada.post('/v1/me/devices', { subscription: phone.subscription, name: 'Phone' });
    before.phone = phone.got.length;
    await asked('Five');
    expect(counts()).toEqual([1, 1, 0]);
    await set({ decision: [] });
    await asked('Six');
    expect(counts()).toEqual([1, 1, 0]);
    const write = (text: string) =>
      bob.post(`${home.path}/talks`, { with: [{ kind: 'person', id: ada.id }], text });
    await write('Hello');
    await world.engine.settle();
    expect(counts()).toEqual([2, 1, 0]);
    // A message never goes by e-mail, even asked for.
    await set({ message: ['mail', 'room'] });
    await write('Again');
    await world.engine.settle();
    expect(counts()).toEqual([2, 2, 0]);
    expect((await ada.post('/v1/me/notices', { wishes: { decision: ['fax'] } })).status).toBe(400);
  });

  test('5. out of hours nothing leaves; when they open, once for all, without what is settled', async () => {
    await set({ message: ['device', 'room'] }, closed());
    const first = await asked('Seven');
    await asked('Eight');
    for (const text of ['Un', 'Deux'])
      await bob.post(`${home.path}/talks`, { with: [{ kind: 'person', id: ada.id }], text });
    await world.engine.settle();
    expect(counts()).toEqual([0, 0, 0]);
    const waiting = await held();
    // Two words in one talk are one piece of news.
    expect(waiting).toHaveLength(3);
    const hours = (waiting[0]!.due.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(1.9);
    expect(hours).toBeLessThanOrEqual(3);
    const { body } = await ada.get(`${home.path}/requests`);
    const seven = body.find((r: { id: string }) => r.id === first);
    expect(
      (await ada.post(`${home.path}/requests/${seven.id}`, { do: 'refuse' })).status,
    ).toBeLessThan(300);
    // Open again: at once, and only once.
    await set({ message: ['device', 'room'] });
    await until(async () => (await held()).length === 0);
    await world.engine.settle();
    expect(counts()).toEqual([1, 1, 0]);
    expect(since().phone[0]).toMatchObject({
      title: '2 nouvelles vous attendent',
      path: `/c/${home.id}/today`,
    });
  });

  test('6. the clock is the one of the person, and may pass midnight', async () => {
    const { hour, day } = clock('Asia/Tokyo');
    await ada.post('/v1/me/zone', { zone: 'Asia/Tokyo' });
    await set({}, { from: hour, to: (hour + 2) % 24, days: [day] });
    await asked('Nine');
    expect(counts()).toEqual([1, 1, 0]);
    const same = { from: 9, to: 9, days: [1] };
    expect(
      (await ada.post('/v1/me/notices', { wishes: { ...ALL, message: [] }, hours: same })).status,
    ).toBe(400);
  });
});
