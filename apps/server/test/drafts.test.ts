import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { askSkill, lined } from '../src/features/drafts/ask.ts';
import { fakeReader } from './reader.ts';
import { createWorld, type Person, type World } from './world.ts';

const url = testDatabaseUrl();

test('a list written in one breath gets its lines back, and nothing else moves', () => {
  expect(lined('1. Lire le message. 2. Répondre en [2. heures]. 3. Relire.')).toBe(
    '1. Lire le message.\n2. Répondre en [2. heures].\n3. Relire.',
  );
  expect(lined('- La réponse part. - Le ton est bon.')).toBe(
    '- La réponse part.\n- Le ton est bon.',
  );
  for (const same of ['1. Un\n2. Deux', 'Un mot - un autre. 2. Deux', '- Lundi - mardi', ''])
    expect(lined(same)).toBe(same);
  // Asked for first, the language holds what follows to it.
  expect(Object.keys((askSkill('x').shape as { properties: object }).properties)[0]).toBe(
    'language',
  );
});

describe.skipIf(!url)('a sentence becomes a text to read again', () => {
  const { reader, state } = fakeReader();
  let world: World;
  let mute: World;
  let ada: Person;
  let bob: Person;
  let home: Awaited<ReturnType<World['company']>>;
  const code = (a: { status: number; body: { error?: { code: string } } }) => [
    a.status,
    a.body?.error?.code,
  ];
  const draft = (who: Person, body: object) => who.post(`${home.path}/drafts`, body);

  beforeAll(async () => {
    world = await createWorld(url!, undefined, { reader });
    [ada, bob] = (await Promise.all(['ada', 'bob'].map((n) => world.person(n)))) as [
      Person,
      Person,
    ];
    home = await world.company(ada);
    await world.join(home.path, ada, bob, 'reader');
  });
  afterAll(async () => {
    await Promise.all([world?.stop(), mute?.stop()]);
    expect(world?.errors.filter((e) => !String(e).includes('draft'))).toEqual([]);
  });

  test('instructions in five parts, which keep what was written; nothing is saved', async () => {
    const agents = async () => (await ada.get(`${home.path}/work`)).body.agents;
    const before = await agents();
    const { status, body } = await draft(ada, {
      what: 'way',
      agent: home.nora.id,
      said: 'Answer within the hour',
      now: 'Be kind.',
    });
    expect(status).toBe(200);
    expect(body).toMatchObject({
      mission: 'Be kind.\n\nAnswer within the hour',
      never: '- Promise a date',
      examples: '',
    });
    expect(await agents()).toEqual(before);
  });

  test('a skill, with when to use it', async () => {
    const { body } = await draft(ada, { what: 'skill', said: 'Greet someone new' });
    expect(body).toEqual({
      name: 'Greet someone new',
      about: 'When: Greet someone new',
      text: '1. Greet someone new',
    });
  });

  test('refused, with the reason: who only reads, nothing said, one at a time, out of order, too many', async () => {
    const skill = { what: 'skill', said: 'Greet someone new' };
    expect(code(await draft(bob, skill))[0]).toBe(403);
    expect(code(await draft(ada, { what: 'skill', said: ' ' }))[0]).toBe(400);
    state.slow = 300;
    const both = await Promise.all([draft(ada, skill), draft(ada, skill)]);
    state.slow = 0;
    expect(both.map((a) => a.status).sort()).toEqual([200, 429]);
    state.down = true;
    expect(code(await draft(ada, skill))).toEqual([502, 'draft_failed']);
    state.down = false;
    for (let i = 0; i < 20; i++) await draft(ada, skill);
    expect(code(await draft(ada, skill))).toEqual([429, 'too_many_drafts']);

    mute = await createWorld(url!);
    const eve = await mute.person('eve');
    const other = await mute.company(eve);
    expect(code(await eve.post(`${other.path}/drafts`, skill))).toEqual([409, 'draft_off']);
  });
});
