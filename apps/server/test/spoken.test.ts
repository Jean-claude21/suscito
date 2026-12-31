import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inSpace } from '@kete/core';
import { testDatabaseUrl } from '@kete/testing';
import { aloud } from '../src/features/calls/aloud.ts';
import { partOf } from '../src/features/files/part.ts';
import type { Reader } from '../src/platform/reader.ts';
import { dial, fakeVoice } from './voice.ts';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();

describe('what is said of a text', () => {
  it('has its words, and neither its signs, its tables nor its code', () => {
    const text = [
      '## Devis Aubry',
      '**Total** : 480 euros, voir [la fiche](https://x.test/a_b)',
      '- la *scie*',
      '- [x] les vis',
      '| a | b |',
      '|---|---|',
      '```js',
      'run()',
      '```',
      'Le fichier plan_final_v2, 3 * 4 * 5',
    ].join('\n');
    expect(aloud(text, '')).toBe(
      'Devis Aubry.\nTotal : 480 euros, voir la fiche.\nla scie.\nles vis.\nLe fichier plan_final_v2, 3 * 4 * 5.',
    );
    expect(aloud('```\nrun()\n```', '')).toBe('');
    expect(aloud('Une phrase. '.repeat(900), 'La suite.')).toMatch(/phrase\.\nLa suite\.$/);
  });
  it('9. is given in parts', () => {
    expect(partOf('bytes=0-', 10)).toEqual({ from: 0, to: 9 });
    expect(partOf('bytes=4-6', 10)).toEqual({ from: 4, to: 6 });
    expect(partOf('bytes=-3', 10)).toEqual({ from: 7, to: 9 });
    expect(partOf('bytes=8-50', 10)).toEqual({ from: 8, to: 9 });
    for (const bad of [undefined, 'bytes=-', 'bytes=20-', 'bytes=6-4', 'bytes=0-1,3-4'])
      expect(partOf(bad, 10)).toBeNull();
  });
});

describe.skipIf(!url)('voices, through the door', () => {
  const fake = fakeVoice();
  const asked: string[] = [];
  const reader: Reader = {
    async read({ read }) {
      asked.push(read);
      return { said: ['La pose est vendredi.'], next: ['Nora prévient le client.'] };
    },
  };
  let w: World;
  let ada: Person;
  let bob: Person;
  let c: Awaited<ReturnType<World['company']>>;
  let talk: string;
  const story = async (id = talk, who = ada) => (await who.get(`${c.path}/cases/${id}`)).body;
  const code = (r: { body: { error?: { code: string } } }) => r.body.error?.code;
  async function record(who = ada, seconds = 3) {
    const page = dial(w.url, `${c.path}/dictate`, who.jar);
    await page.ready;
    for (let i = 0; i < seconds; i++) page.send(new Uint8Array(32_000));
    page.send({ keep: true });
    await page.closed;
    return page.told[0];
  }

  beforeAll(async () => {
    w = await createWorld(url!, undefined, { voice: fake.voice, voiceSeconds: 600, reader });
    ada = await w.person('ada', 'fr');
    bob = await w.person('bob', 'fr');
    c = await w.company(ada);
    await w.join(c.path, ada, bob, 'member');
    await w.machine(ada);
    talk = (
      await ada.post(`${c.path}/talks`, { with: [{ kind: 'agent', id: c.nora.id }], call: true })
    ).body.id;
  });
  afterAll(() => w?.stop());

  it('1, 2 and 7. a voice goes with its words; the agent answers them; nobody else hears it', async () => {
    const { text, file } = await record();
    expect(text).toBe('heard 96000 bytes');
    expect(file).toMatchObject({ name: 'Message vocal.wav', type: 'audio/wav' });
    const said = { text, files: [file.id], spoken: file.id };
    // Another's voice is not said as one's own, nor a file that is not joined.
    expect(code(await ada.post(`${c.path}/cases/${talk}/say`, { ...said, files: [] }))).toBe(
      'bad_request',
    );
    const own = (await bob.post(`${c.path}/talks`, { with: [{ kind: 'person', id: ada.id }] })).body
      .id;
    expect(code(await bob.post(`${c.path}/cases/${own}/say`, said))).toBe('bad_request');
    expect((await ada.post(`${c.path}/cases/${talk}/say`, said)).status).toBe(201);
    await until(async () =>
      (await story()).messages.find((m: { text: string }) => m.text.includes('You said: heard')),
    );
    expect((await story()).messages[0].spoken).toEqual({ file: file.id, seconds: 3 });
    const heard = await fetch(`${w.url}${c.path}/files/${file.id}`, {
      headers: { cookie: ada.jar, range: 'bytes=44-1043' },
    });
    expect(heard.status).toBe(206);
    expect(heard.headers.get('content-range')).toBe('bytes 44-1043/96044');
    expect((await heard.arrayBuffer()).byteLength).toBe(1000);
    expect((await bob.get(`${c.path}/files/${file.id}/about`)).status).toBe(404);
  });

  it('3. its words are found, corrected, and go with it', async () => {
    const { id, spoken } = (await story()).messages[0];
    const on = `${c.path}/cases/${talk}/messages/${id}`;
    await ada.put(`${on}/text`, { text: 'La pose est vendredi' });
    expect((await ada.get(`${c.path}/said?text=pose&talk=${talk}`)).body.found).toHaveLength(1);
    expect((await story()).messages[0].spoken).toEqual(spoken);
    expect((await ada.delete(on)).status).toBe(204);
    expect((await ada.get(`${c.path}/files/${spoken.file}/about`)).status).toBe(404);
  });

  it('5. nothing said is lost when it cannot be written, and silence is not sent', async () => {
    fake.state.deaf = true;
    const lost = await record();
    fake.state.deaf = false;
    expect(lost.text).toBe('');
    const said = { text: '', files: [lost.file.id], spoken: lost.file.id };
    expect((await ada.post(`${c.path}/cases/${talk}/say`, said)).status).toBe(201);
    expect(await record(ada, 0)).toEqual({ text: '' });
  });

  it('6 and 7. a message is read aloud, stops, and counts', async () => {
    const answer = (await story()).messages.find(
      (m: { actor: { kind: string } }) => m.actor.kind === 'agent',
    );
    const path = `${c.path}/cases/${talk}/messages/${answer.id}/sound`;
    const ask = (who: Person, signal?: AbortSignal) =>
      fetch(w.url + path, {
        method: 'POST',
        headers: { cookie: who.jar, 'content-type': 'application/json' },
        body: '{}',
        ...(signal && { signal }),
      });
    const used = () => inSpace(w.db, c.id, (tx) => w.engine.work.voiceUsed(tx));
    const before = await used();
    const sound = await ask(ada);
    expect(sound.status).toBe(200);
    expect((await sound.arrayBuffer()).byteLength).toBe(20 * 4800);
    expect(fake.read.at(-1)).toContain('You said');
    await until(async () => (await used()) === before + 2);
    expect((await ask(bob)).status).toBe(404);
    const stop = new AbortController();
    const cut = await ask(ada, stop.signal);
    await cut.body!.getReader().read();
    stop.abort();
    await until(async () => (await used()) === before + 3);
    fake.state.full = true;
    expect((await ask(ada)).status).toBe(503);
    fake.state.full = false;
  });

  it('8. a call that said something is summed up below it; a short one is not', async () => {
    const { id } = (
      await ada.post(`${c.path}/talks`, { with: [{ kind: 'agent', id: c.nora.id }], call: true })
    ).body;
    const call = async (...said: [string, string][]) => {
      const page = dial(w.url, `${c.path}/cases/${id}/call`, ada.jar);
      await until(async () => page.told.find((t) => t.ready));
      for (const [one, other] of said) fake.exchange(one, other);
      page.send({ end: true });
      await page.closed;
    };
    await call(['Bonjour', 'Bonjour Ada.']);
    await call(
      [
        'Quel jour pour la pose chez Aubry ?',
        'Vendredi matin est libre, à huit heures. '.repeat(3),
      ],
      ['Va pour vendredi.', 'C’est noté : vendredi à huit heures, à deux. Je préviens le client.'],
    );
    const runs = await until(async () => {
      const all = (await story(id)).runs;
      return all.at(-1).summary && all;
    });
    expect(runs.map((r: { summary: object }) => r.summary)).toEqual([
      null,
      { said: ['La pose est vendredi.'], next: ['Nora prévient le client.'] },
    ]);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatch(/^Person: Quel jour/);
  });
});
