import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inSpace } from '@kete/core';
import { testDatabaseUrl } from '@kete/testing';
import { dial, fakeVoice } from './voice.ts';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();

describe.skipIf(!url)('calls', () => {
  const fake = fakeVoice();
  let w: World;
  let ada: Person;
  let c: Awaited<ReturnType<World['company']>>;
  let talk: string;
  const begin = async (who = ada) =>
    (await who.post(`${c.path}/talks`, { with: [{ kind: 'agent', id: c.nora.id }], call: true }))
      .body.id;
  const story = async (id = talk) => (await ada.get(`${c.path}/cases/${id}`)).body;
  const ring = (id = talk, who = ada, origin?: string) =>
    dial(w.url, `${c.path}/cases/${id}/call`, who.jar, origin);
  const line = () => fake.lines.at(-1)!;

  beforeAll(async () => {
    w = await createWorld(url!, undefined, { voice: fake.voice, voiceSeconds: 600 });
    ada = await w.person('ada', 'fr');
    c = await w.company(ada);
    talk = await begin();
  });
  afterAll(() => w?.stop());

  it('1, 2 and 3. speaks as the agent it is, acts, opens a page, and leaves its words', async () => {
    expect((await ada.get('/v1/me')).body.voice).toBe(true);
    const page = ring();
    await until(async () => page.told.find((t) => t.ready));
    expect(line().told).toContain('You are Nora');
    expect(line().told).toContain('# A call');
    expect(line().told).toContain('Write in French');
    const names = line().tools.map((t) => t.name);
    expect(names).toContain('open_on_screen');
    expect(names).toContain('save_record');
    expect(names).not.toContain('ask_person');

    page.send(new Uint8Array(1280));
    await until(async () => line().heard === 1280);
    line().words('person', 'Ajoute Zoé');
    const { id: model } = (await ada.get(`${c.path}/models`)).body[0];
    const saved = await line().tool({
      name: 'save_record',
      given: { model, values: { title: 'Zoé Martin' }, reason: 'Asked on a call' },
    });
    expect(saved).not.toContain('Refused');
    const [zoe] = (await ada.get(`${c.path}/search?q=zoe`)).body;
    const open = (given: object) => line().tool({ name: 'open_on_screen', given: { ...given } });
    expect(await open({ kind: 'record', id: zoe.id })).toContain('open');
    expect(await open({ kind: 'model', id: model })).toContain('open');
    expect(await open({ kind: 'case', id: talk })).toContain('open');
    expect(await open({ kind: 'record', id: talk })).toContain('no such');
    expect(await open({ kind: 'elsewhere' })).toContain('Refused');
    expect(page.told.filter((t) => t.open).map((t) => t.open)).toEqual([
      { kind: 'record', id: zoe.id, model },
      { kind: 'model', id: model },
      { kind: 'case', id: talk },
    ]);
    fake.speak('C’est fait.');
    page.send({ say: 'Son adresse est zoe@example.org' });
    await until(async () => line().notes.includes('Son adresse est zoe@example.org'));
    line().words('agent', 'Je le no');
    line().cut();
    page.send({ end: true });
    expect(await page.closed).toBe('ended');
    expect(page.sound()).toBe(4800);

    const { case: held, messages, runs } = await story();
    expect(held.title).toBe('Ajoute Zoé');
    expect(
      messages.map((m: { actor: { kind: string }; text: string }) => [m.actor.kind, m.text]),
    ).toEqual([
      ['person', 'Ajoute Zoé'],
      ['agent', 'C’est fait.'],
      ['person', 'Son adresse est zoe@example.org'],
      ['agent', 'Je le no'],
    ]);
    expect(runs).toMatchObject([{ state: 'done', call: true, problem: null }]);
    expect(line().notes).toContain('closed');
    expect((await ada.get(`${c.path}/review?days=1&zone=UTC`)).body[0]).toMatchObject({
      passes: 1,
    });
  });

  it('4. is for who may work there, from our own pages', async () => {
    expect(await ring(talk, ada, 'https://elsewhere.example').closed).toContain('403');
    const bob = await w.person('bob');
    expect(await ring(talk, bob).closed).toContain('404');
    await w.join(c.path, ada, bob, 'member');
    // In the company, not in that talk.
    expect(await ring(talk, bob).closed).toBe('case_unknown');
    const cleo = await w.person('cleo');
    await w.join(c.path, ada, cleo, 'reader');
    expect(await ring(talk, cleo).closed).toContain('403');
    expect(await ring(talk, { ...ada, jar: '' }).closed).toContain('401');
  });

  it('7. says why it ends, and never holds the talk', async () => {
    fake.state.full = true;
    expect(await ring().closed).toBe('voice_full');
    fake.state.full = false;
    const lost = ring();
    await until(async () => lost.told.find((t) => t.ready));
    fake.exchange('Tu es là ?', 'Oui.');
    line().over('lost');
    expect(await lost.closed).toBe('voice_lost');
    // A page that disappears says nothing.
    const gone = ring();
    await until(async () => gone.told.find((t) => t.ready));
    gone.drop();
    await until(async () =>
      (await story()).runs.every((r: { state: string }) => r.state === 'done'),
    );
    // The server stops.
    const page = ring();
    await until(async () => page.told.find((t) => t.ready));
    await w.calling.stop();
    expect(await page.closed).toBe('stopped');
    const { messages, runs } = await story();
    expect(messages.slice(-2).map((m: { text: string }) => m.text)).toEqual(['Tu es là ?', 'Oui.']);
    expect(runs.every((r: { state: string }) => r.state === 'done')).toBe(true);
  });

  it('6 and 9. dictates, and stops when the day is used up', async () => {
    const page = dial(w.url, `${c.path}/dictate`, ada.jar);
    await page.ready;
    page.send(new Uint8Array(32_000));
    page.send({ end: true });
    await page.closed;
    expect(page.told).toEqual([{ text: 'heard 32000 bytes' }]);
    const short = dial(w.url, `${c.path}/dictate`, ada.jar);
    await short.ready;
    short.send({ end: true });
    await short.closed;
    expect(short.told).toEqual([{ text: '' }]);

    await inSpace(w.db, c.id, (tx) => w.engine.work.dictated(tx, ada.id, 595));
    const late = dial(w.url, `${c.path}/dictate`, ada.jar);
    await late.ready;
    late.send(new Uint8Array(64_000).subarray(0, 60_000));
    late.send(new Uint8Array(60_000));
    late.send(new Uint8Array(60_000));
    late.send({ end: true });
    expect(await late.closed).toBe('voice_minutes');
    expect(await ring().closed).toBe('voice_minutes');
    // Writing goes on.
    expect(
      (await ada.post(`${c.path}/cases/${talk}/say`, { text: 'Bonjour' })).status,
    ).toBeLessThan(300);
  });

  it('8. offers nothing where no voice is set', async () => {
    const mute = await createWorld(url!);
    try {
      const eve = await mute.person('eve');
      const { path } = await mute.company(eve);
      expect((await eve.get('/v1/me')).body.voice).toBe(false);
      expect(await dial(mute.url, `${path}/dictate`, eve.jar).closed).toContain('404');
    } finally {
      await mute.stop();
    }
  });
});
