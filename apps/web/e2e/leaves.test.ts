import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, type Person, type Stage } from './stage.ts';

// What a page shows is deleted: the page is told of it live, before the answer comes, and one still leaves it.
let s: Stage;
let ada: Person;
let page: Page;
let c: Awaited<ReturnType<Stage['company']>>;

beforeAll(async () => {
  s = await createStage();
  ada = await s.world.person('Ada', 'fr');
  c = await s.company(ada, 'Atelier');
  page = await s.open(`${c.at}/teams`, { as: ada });
  // The answer to every deletion is held, long enough for the page to read its lists again.
  await page.route('**/v1/c/**', async (route) => {
    if (route.request().method() !== 'DELETE') return route.fallback();
    const response = await route.fetch();
    await new Promise((done) => setTimeout(done, 1500));
    await route.fulfill({ response });
  });
}, 90_000);
afterAll(() => s?.stop());

const made = async (kind: string, definition: object) => {
  const { status, body } = await ada.post(`${c.api}/${kind}`, { definition });
  expect(status, JSON.stringify(body)).toBeLessThan(300);
  return body.id as string;
};
const members = () => [{ kind: 'person', id: ada.id }];

test.each([
  [
    'a team',
    async () => `teams/${await made('teams', { name: 'Accueil', members: members() })}?show=about`,
    '/teams',
  ],
  [
    'a project',
    async () =>
      `projects/${await made('projects', { name: 'Salon', objective: { text: 'Vingt clients' }, members: members() })}`,
    '/diagram',
  ],
  [
    'an attribution',
    async () => `diagram/${(await ada.get(`${c.api}/work`)).body.attributions[0].id}`,
    '/diagram?view=how',
  ],
  [
    'an agent',
    async () => `agents/${await made('agents', { name: 'Lira', role: 'Atelier' })}?show=sheet`,
    '/today',
  ],
])('deleted, %s leaves its page', async (_, make, to) => {
  await page.goto(`${s.world.url}${c.at}/${await make()}`);
  await page.getByRole('button', { name: 'Supprimer' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
  await page.waitForURL((url) => url.pathname + url.search === c.at + to);
  await page.getByRole('heading', { level: 1 }).first().waitFor();
});
