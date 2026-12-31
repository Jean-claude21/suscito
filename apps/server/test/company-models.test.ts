import { testDatabaseUrl } from '@kete/testing';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { readyModel } from '../src/features/company-models/ready/index.ts';
import { chosen, everyAnswer } from '../src/features/company-models/shape.ts';
import { createWorld, type Person, until, type World } from './world.ts';

const url = testDatabaseUrl();
/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
const KEYS = ['solo', 'craft', 'meals'];

/** As few answers as it takes for each form of each application to be installed once. */
function covering(key: string) {
  const model = readyModel(key, 'en');
  const left = new Set(model.apps);
  const kept: Record<string, string>[] = [];
  const all = everyAnswer(model);
  const wins = (a: Record<string, string>) => chosen(model, a).apps.filter((x) => left.has(x));
  while (left.size) {
    const best = all.reduce((a, b) => (wins(b).length > wins(a).length ? b : a));
    for (const x of wins(best)) left.delete(x);
    kept.push(best);
  }
  return kept;
}

describe.skipIf(!url)('starting from the shape of a company', () => {
  let world: World;
  let ada: Person;
  const company = async (name: string, who = ada) => {
    const at = `/v1/c/${(await who.post('/v1/companies', { name })).body.id}`;
    const get = async (path: string) => (await who.get(`${at}${path}`)).body;
    const tables = async () =>
      Object.fromEntries((await get('/models')).map((m: any) => [m.name, m])) as Record<
        string,
        any
      >;
    const write = async (...ops: object[]) => {
      const { status, body } = await who.post(`${at}/changes`, { ops });
      expect(status, JSON.stringify(body)).toBe(200);
      return body.effects as any[];
    };
    const list = async (table: string) =>
      (await who.post(`${at}/records/list`, { model: (await tables())[table].id })).body
        .records as any[];
    return {
      at,
      get,
      tables,
      write,
      list,
      look: async (key: string, answers: object = {}, more: object = {}) =>
        (await who.post(`${at}/company-models/${key}/look`, { answers, ...more })).body,
      install: (key: string, answers: object = {}, more: object = {}) =>
        who.post(`${at}/company-models/${key}`, { answers, sample: true, ...more }),
      make: async (table: string, values: object) =>
        (await write({ kind: 'record.create', model: (await tables())[table].id, values }))[0]
          .id as string,
      change: (record: string, values: object) => write({ kind: 'record.update', record, values }),
      values: async (record: string) => (await get(`/records/${record}`)).values,
      named: async (table: string, start: string) =>
        (await list(table)).find((r) => r.values.title.startsWith(start)),
    };
  };
  type Company = Awaited<ReturnType<typeof company>>;
  const code = (a: any) => [a.status, a.body?.error?.code];
  const names = (all: any[]) => all.map((x) => x.definition?.name ?? x.name).sort();

  beforeAll(async () => {
    world = await createWorld(url!);
    ada = await world.person('ada');
  });
  afterAll(async () => {
    await world?.stop();
    expect(world?.errors).toEqual([]);
  });

  test('three shapes, only for whoever manages', async () => {
    const c = await company('Doors');
    expect((await c.get('/company-models')).map((m: any) => m.key).sort()).toEqual(
      [...KEYS].sort(),
    );
    const bob = await world.person('bob');
    await world.join(c.at, ada, bob, 'member');
    const asked = await Promise.all([
      bob.get(`${c.at}/company-models`),
      bob.post(`${c.at}/company-models/solo/look`, {}),
      bob.post(`${c.at}/company-models/solo`, { sample: true }),
      bob.get(`${c.at}/start`),
      bob.delete(`${c.at}/start/example`),
    ]);
    expect(asked.map((a) => a.status)).toEqual([403, 403, 403, 403, 403]);
    expect((await ada.post(`${c.at}/company-models/nothing/look`, {})).status).toBe(404);
    expect((await c.look('solo', { sell: 'gold' })).error.code).toBe('bad_request');
  });

  test.each(KEYS)(
    '%s: at most four questions, and each answer changes what is shown',
    async (key) => {
      const c = await company(`Asked ${key}`);
      const first = await c.look(key);
      expect(first.questions.length).toBeLessThanOrEqual(4);
      const shown = ({ path, apps, agents, teams, goals }: any) =>
        JSON.stringify({ path, apps, agents, teams, goals });
      for (const q of first.questions) {
        const looks = await Promise.all(
          q.options.map(async (o: any) => shown(await c.look(key, { [q.key]: o.key }))),
        );
        expect([q.key, new Set(looks).size]).toEqual([q.key, q.options.length]);
      }
      // Nothing is there yet.
      expect([await c.get('/models'), (await c.get('/work')).agents]).toEqual([[], []]);
    },
  );

  describe.each(KEYS)('%s', (key) => {
    test.each(covering(key).map((a, i) => [Object.values(a).join(' '), a, i] as const))(
      'installs whole, once: %s',
      async (_, answers, i) => {
        const locale = i % 2 ? 'fr' : 'en';
        const one = await world.person(`${key}-${i}`, locale);
        const c = await company('Fresh', one);
        const look = await c.look(key, answers);
        const done = await c.install(key, answers);
        expect(done.status, world.errors.at(-1) ?? JSON.stringify(done.body)).toBe(201);
        const { agents, teams, attributions } = await c.get('/work');
        expect(names(agents)).toEqual(names(look.agents));
        expect(names(teams)).toEqual(names(look.teams));
        const apps = (await c.get('/apps')).installed;
        expect(names(apps)).toEqual(names(look.apps));
        expect(attributions.every((a: any) => a.enabled && !a.broken)).toBe(true);
        // Each agent has its method, the one that was shown, and one work is read by a person.
        const known = await c.get('/skills');
        const by = new Map(known.map((s: any) => [s.id, s.name]));
        for (const a of look.agents) {
          const { skills } = agents.find((x: any) => x.definition.name === a.name).definition;
          expect(skills.map((s: string) => by.get(s))).toEqual(a.skills.map((s: any) => s.name));
          expect(skills.length).toBeGreaterThan(0);
          expect(a.skills.every((s: any) => s.about && s.text.split('\n').length > 2)).toBe(true);
        }
        expect(known.every((s: any) => !s.everyone)).toBe(true);
        expect((await c.get('/views')).some((v: any) => v.lost)).toBe(false);
        const { goals } = await c.get('/goals');
        expect(goals.map((g: any) => g.definition.text).sort()).toEqual(
          look.goals.map((g: any) => g.text).sort(),
        );
        // They all count records, and what is made up counts for nothing yet.
        expect(goals.every((g: any) => g.definition.count)).toBe(true);
        const start = await c.get('/start');
        expect(start.first.length).toBeGreaterThan(3);
        expect(start.first.length).toBeLessThanOrEqual(5);
        expect(start.sample).toBe(look.sample);
        // Written like what is brought from elsewhere: nothing woke.
        expect(await c.get('/cases')).toEqual([]);
        // Goals are counted beside the answer: the picture is taken once they are.
        await world.engine.settle();
        const before = [await c.tables(), await c.get('/work'), await c.get('/goals')];
        expect((await c.look(key, answers)).brings).toBe(false);
        expect(code(await c.install(key, answers))).toEqual([409, 'nothing_to_add']);
        expect([await c.tables(), await c.get('/work'), await c.get('/goals')]).toEqual(before);
      },
      20_000,
    );
  });

  test('alone: a quote accepted gives its two invoices and its project', async () => {
    const c = await company('Alone');
    await c.install('solo', { sell: 'work', come: 'word', pay: 'two' });
    expect((await c.get('/work')).teams).toEqual([]);
    const client = await c.make('Clients', { title: 'Lea' });
    const quote = await c.make('Quotes', {
      title: 'A logo',
      client,
      lines: [{ what: 'Logo', quantity: 1, price: 1000, rate: 20 }],
    });
    // What a new one holds: how one is paid.
    expect((await c.values(quote)).parts.map((p: any) => p.percent)).toEqual([30, 70]);
    await c.change(quote, { step: 'Accepted' });
    const invoices = await until(async () => {
      const all = await c.list('Invoices');
      return all.length === 2 && all;
    });
    expect(invoices.map((r) => Number(r.values.total.amount ?? r.values.total)).sort()).toEqual([
      360, 840,
    ]);
    const project = await until(() => c.named('My projects', 'A logo'));
    expect([project.values.quote, project.values.client]).toEqual([quote, client]);
    const goal = (await c.get('/goals')).goals.find((g: any) => /quotes/.test(g.definition.text));
    expect(goal.place.kind).toBe('company');
    expect(goal.now).toBe(1);
  });

  test('a form filled in wakes the agent, and says when its quote is drafted', async () => {
    const c = await company('Form');
    await c.install('solo', { come: 'form' });
    const machine = await world.machine(ada);
    const quote = await c.named('Quotes', 'Studio');
    const { attributions } = await c.get('/work');
    const { id, definition } = attributions.find(
      (a: any) => a.definition.name === 'Prepare a quote',
    );
    const result = JSON.stringify({ summary: 'A logo; the size is missing.', quote: quote.id });
    await ada.post(`${c.at}/attributions`, {
      id,
      definition: { ...definition, purpose: `DO publish_result ${result}` },
    });
    const asked = await c.make('Requests received', {
      title: 'A logo',
      name: 'Lea',
      email: 'lea@example.org',
    });
    expect((await c.values(asked)).step).toBe('Received');
    // A person reads it first: what they say of it is what the agent learns from.
    const read = await until(async () => (await c.get('/requests'))[0]);
    expect(read.kind).toBe('result');
    expect((await c.values(asked)).step).toBe('Received');
    await ada.post(`${c.at}/requests/${read.id}`, { do: 'accept' });
    await until(async () => (await c.values(asked)).step === 'Draft quote');
    await machine.stop();
  });

  test('a workshop: from the quote to the purchases, the site and the call back', async () => {
    const c = await company('Workshop');
    await c.install('craft', { do: 'set', stock: 'no', pay: 'one' });
    const client = await c.make('Clients', { title: 'The inn' });
    const quote = await c.make('Quotes', { title: 'A bar', client });
    await c.change(quote, { step: 'Accepted' });
    const order = await until(() => c.named('Orders', 'A bar'));
    await c.change(order.id, {
      supplies: [
        { what: 'Oak', quantity: 4 },
        { what: 'Oil', quantity: 1 },
      ],
      day: '2027-02-01',
    });
    await c.change(order.id, { step: 'Planned' });
    const bought = await until(async () => {
      const all = await c.list('Things to buy');
      return all.length === 2 && all;
    });
    expect(bought.map((r) => [r.values.title, r.values.order]).sort()).toEqual([
      ['Oak', order.id],
      ['Oil', order.id],
    ]);
    const site = await until(() => c.named('The sites', 'A bar'));
    await c.change(site.id, { step: 'Finished' });
    const follow = await until(() => c.named('Follow-ups', 'A bar'));
    expect((await c.values(order.id)).step).toBe('Delivered');
    const days = (Date.parse(follow.values.day) - Date.now()) / 86_400_000;
    expect(Math.abs(days - 30)).toBeLessThan(1.5);
    expect(follow.values.client).toBe(client);
  });

  test('an association: a menu gives its food and its round; each team sees what it needs', async () => {
    const c = await company('Meals');
    await c.install('meals', { where: 'home', food: 'gift' });
    const menu = await c.named('Menus', 'Squash');
    await c.change(menu.id, { step: 'Chosen' });
    const listed = await until(async () => {
      const all = (await c.list('Food to gather')).filter((r) => r.values.menu === menu.id);
      return all.length === 3 && all;
    });
    expect(listed.map((r) => r.values.title).sort()).toEqual([
      'Bread (example)',
      'Lentils',
      'Squash',
    ]);
    await until(() => c.named('The rounds', 'Squash'));

    const eve = await world.person('eve');
    await world.join(c.at, ada, eve, 'member');
    const sees = async () => (await eve.get(`${c.at}/models`)).body.map((m: any) => m.name).sort();
    expect(await sees()).toEqual([]);
    const { teams } = await c.get('/work');
    const rounds = teams.find((t: any) => t.definition.name === 'Delivery');
    const { definition } = rounds;
    await ada.post(`${c.at}/teams`, {
      id: rounds.id,
      definition: {
        ...definition,
        members: [...definition.members, { kind: 'person', id: eve.id }],
      },
    });
    expect(await sees()).toEqual(['Menus', 'People served', 'The rounds']);
    const person = await c.named('People served', 'Mrs');
    const change = (record: string, values: object) =>
      eve.post(`${c.at}/changes`, { ops: [{ kind: 'record.update', record, values }] });
    expect((await change(person.id, { diet: 'None' })).status).toBe(403);
    const round = await c.named('The rounds', 'Around');
    expect((await change(round.id, { step: 'On the way' })).status).toBe(200);
  });

  test('what is left out is not missed: names, agents, teams, applications, goals', async () => {
    const c = await company('Less');
    const more = {
      without: ['agent:tom', 'team:sales', 'app:after', 'goal:accepted'],
      names: { 'agent:mila': 'Zoe', 'app:sales': 'Clients and money', 'team:after': 'Care' },
    };
    const look = await c.look('craft', { do: 'make' }, more);
    expect(look.path.find((p: any) => /filled in/.test(p.what)).who).toBeNull();
    expect(look.path[0].who).toBe('Zoe');
    expect((await c.install('craft', { do: 'make' }, more)).status).toBe(201);
    const { agents, teams, attributions } = await c.get('/work');
    expect([names(agents), names(teams)]).toEqual([['Zoe'], ['Care']]);
    expect(names((await c.get('/apps')).installed)).toEqual(['Clients and money', 'Workshop']);
    // What Tom would have done comes back to the person.
    const fill = attributions.find((a: any) => a.definition.name === 'Fill in the quote');
    expect(fill.definition.holder).toEqual({ kind: 'person', id: ada.id });
    // No step leads to what is not there.
    expect(names(attributions)).not.toContain('Plan the call back');
    expect((await c.get('/goals')).goals.map((g: any) => g.definition.text)).toEqual([
      'Ask every client served how it goes',
    ]);

    const none = { without: KEYS_OF(look) };
    expect((await (await company('None')).look('craft', { do: 'make' }, none)).brings).toBe(false);
  });
  const KEYS_OF = (l: any) =>
    (['app', 'agent', 'team', 'goal'] as const).flatMap((k) =>
      l[`${k}s`].map((x: any) => `${k}:${x.key}`),
    );

  test('what agents know: one’s own is kept, and what nobody would follow does not come', async () => {
    const c = await company('Knows');
    const mine = { name: 'write a REMINDER', text: 'My way.' };
    const own = await ada.post(`${c.at}/skills`, { ...mine, to: 'everyone' });
    await ada.delete(`${c.at}/skills/${own.body.id}/on/everyone`);
    const more = { without: ['agent:mila'] };
    const look = await c.look('craft', {}, more);
    const tom = look.agents.find((a: any) => a.key === 'tom');
    expect(tom.skills.map((s: any) => s.kept)).toEqual([false, true]);
    await c.install('craft', {}, more);
    const known = await c.get('/skills');
    expect(names(known)).toEqual(['Prepare a quote', 'write a REMINDER']);
    const { definition } = (await c.get('/work')).agents[0];
    expect(definition.skills).toContain(own.body.id);
    expect((await c.get(`/skills/${own.body.id}`)).text).toBe('My way.');
    // The first thing to do leads to what this agent follows.
    const { to } = (await c.get('/start')).first.find((f: any) => f.key === 'skill');
    expect(definition.skills).toContain(to.skill);
  });

  test('the limits that are shown are those that are kept', async () => {
    const c = await company('Limits');
    const { agents } = await c.look('meals');
    await c.install('meals');
    const here = (await c.get('/work')).agents;
    for (const a of agents) {
      const { access, rights } = here.find((x: any) => x.definition.name === a.name).definition;
      expect([a.level, a.send]).toEqual([access.level, rights.send_message ?? 'ask']);
    }
    expect(agents.map((a: any) => a.send)).toEqual(['ask', 'never']);
  });

  test('a company that lives already: all is kept, and leaned on', async () => {
    const c = await company('Living');
    const file = await c.get('/apps/ready/sales');
    await ada.post(`${c.at}/apps`, { file });
    await ada.post(`${c.at}/agents`, { definition: { name: 'Mila', role: 'Ours' } });
    const client = await c.make('Clients', { title: 'Old friend' });
    const quote = await c.make('Quotes', { title: 'Old quote', client });
    const was = [await c.list('Clients'), await c.list('Quotes'), (await c.tables()).Clients];
    const look = await c.look('craft', { do: 'make' });
    expect(look.apps.filter((a: any) => a.kept).map((a: any) => a.key)).toEqual(['sales']);
    expect(look.agents.filter((a: any) => a.kept).map((a: any) => a.role)).toEqual(['Ours']);
    expect((await c.install('craft', { do: 'make' })).status).toBe(201);
    expect([await c.list('Clients'), await c.list('Quotes'), (await c.tables()).Clients]).toEqual(
      was,
    );
    expect(Object.keys(await c.tables()).filter((n) => /\d$/.test(n))).toEqual([]);
    await c.change(quote, { step: 'Accepted' });
    const order = await until(() => c.named('Orders', 'Old quote'));
    expect(order.values.client).toBe(client);
    // A second shape beside the first: what they share is there once.
    const solo = await c.look('solo', { sell: 'work' });
    expect(solo.apps.map((a: any) => [a.key, a.kept])).toEqual([
      ['quotes', true],
      ['projects', false],
    ]);
  });

  test('the example leaves with what came of it, and what is one’s own stays', async () => {
    const c = await company('Example');
    await c.install('solo', { sell: 'work', come: 'word' });
    const own = await c.make('Clients', { title: 'Truly mine' });
    const quote = await c.named('Quotes', 'Studio');
    await c.change(quote.id, { step: 'Accepted' });
    await until(async () => (await c.list('Invoices')).length === 2);
    await until(() => c.named('My projects', 'Studio'));
    const shown = await c.get('/start/example');
    expect(
      shown
        .filter((r: any) => !r.made_up)
        .map((r: any) => r.model)
        .sort(),
    ).toEqual(['Invoices', 'Invoices', 'My projects']);
    const start = await c.get('/start');
    expect(start.first.find((f: any) => f.key === 'client').done).toBe(true);
    const { status, body } = await ada.delete(`${c.at}/start/example`);
    expect(status, JSON.stringify(body)).toBe(200);
    expect((await c.list('Clients')).map((r) => r.id)).toEqual([own]);
    for (const t of ['Quotes', 'Invoices', 'My projects']) expect(await c.list(t)).toEqual([]);
    expect((await c.get('/start')).sample).toBe(0);
    expect((await ada.delete(`${c.at}/start/example`)).status).toBe(404);
    expect((await ada.post(`${c.at}/changes/${body.change}/undo`, {})).status).toBe(200);
    expect(await c.list('Invoices')).toHaveLength(2);
    expect((await c.values(quote.id)).step).toBe('Accepted');
  });

  test('the first days: what is opened is ticked, and one may stop seeing it', async () => {
    const c = await company('Days');
    await c.install('craft', {}, { sample: false });
    const at = async () =>
      (await c.get('/start')).first.filter((f: any) => f.done).map((f: any) => f.key);
    expect([await at(), (await c.get('/start')).sample]).toEqual([[], 0]);
    await ada.post(`${c.at}/start/seen`, { key: 'skill' });
    await ada.post(`${c.at}/start/seen`, { key: 'skill' });
    expect(await at()).toEqual(['skill']);
    await ada.delete(`${c.at}/start`);
    expect((await c.get('/start')).first).toEqual([]);
  });

  test('all of it, or nothing', async () => {
    const c = await company('Whole');
    const all = async (x: Company) => [
      await x.get('/models'),
      await x.get('/work'),
      (await x.get('/apps')).installed,
      (await x.get('/goals')).goals,
    ];
    const was = await all(c);
    // It fails at the very end.
    await world.db.query(
      'alter table company_starts add constraint broken check (false) not valid',
    );
    const { status } = await c.install('craft');
    await world.db.query('alter table company_starts drop constraint broken');
    expect(status).toBe(500);
    expect(world.errors.splice(0)).toHaveLength(1);
    expect(await all(c)).toEqual(was);
    expect((await c.install('craft')).status).toBe(201);
  });
});
