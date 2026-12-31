import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { until } from '../../server/test/world.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
let s: Stage;
let ada: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let nora: string;
let page: Page;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};
const wide = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const say = async (text: string) => {
  const talk = { with: [{ kind: 'agent', id: nora }], text };
  return (await ada.post(`${c.api}/talks`, talk)).body.id as string;
};
const used = async () => (await ada.get(`${c.api}/caps`)).body.caps[0].used as number;
const at = () => `${c.at}/administration?show=agents`;

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  c = await s.company(ada);
  const { agents } = (await ada.get(`${c.api}/work`)).body;
  nora = agents.find((a: any) => a.definition.name === 'Nora').id;
  await s.world.machine(ada);
  await say('Bonjour');
  await until(async () => (await used()) === 1);
});
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('one writes a limit at the keyboard, and sees where it stands', async () => {
  page = await s.open(at(), { as: ada });
  const all = page.getByRole('spinbutton', { name: 'Travaux par mois : Tous les agents ensemble' });
  await all.focus();
  await page.keyboard.type('40');
  await page.keyboard.press('Enter');
  await page.getByText('1 sur 40 ce mois-ci').waitFor();
  await page.getByRole('spinbutton', { name: 'Travaux par mois : Nora' }).fill('1');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText('Atteint. 1 sur 1 ce mois-ci').waitFor();
  await shot(page, 'caps');
});

test('whoever waits for the agent learns why', async () => {
  const id = await say('Encore une question');
  await page.goto(`${s.world.url}${c.at}/talks/${id}`);
  await page.getByText('Nora attend : le plafond du mois est atteint.').waitFor();
  await shot(page, 'talk');
  for (const theme of ['light', 'dark']) {
    const phone = await s.open(`${c.at}/today`, { as: ada, size: PHONE, lang: 'en', theme });
    await phone.getByText('The limit of the month is reached').waitFor();
    await phone.getByText('1 work waits.').waitFor();
    await shot(phone, `home-${theme}`);
    expect(await wide(phone)).toBeLessThanOrEqual(0);
    await phone.goto(`${s.world.url}${at()}`);
    await phone.getByText('Reached. 1 of 1 this month').waitFor();
    await shot(phone, `phone-${theme}`);
    expect(await wide(phone)).toBeLessThanOrEqual(0);
    await phone.close();
  }
  // Emptied, nothing is held any more: what waited goes on.
  await page.goto(`${s.world.url}${at()}`);
  await page.getByRole('spinbutton', { name: 'Travaux par mois : Nora' }).fill('');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await until(async () => (await used()) === 2);
  await until(async () => !(await ada.get(`${c.api}/work`)).body.busy.length);
});

test('an objective says what the agents did, and that it is not for it alone', async () => {
  const day = (n: number) =>
    new Date(Date.now() + n * 86_400_000).toLocaleDateString('sv', { timeZone: 'Europe/Paris' });
  const definition = {
    text: 'Dix clients de plus',
    target: 10,
    unit: 'clients',
    start: day(-1),
    by: day(60),
    owner: ada.id,
  };
  const made = await ada.post(`${c.api}/goals`, {
    place: { kind: 'company', id: c.api.split('/').at(-1) },
    definition,
  });
  expect(made.status).toBeLessThan(300);
  await page.goto(`${s.world.url}${c.at}/objectives/${made.body.id}`);
  await page.getByText(/^2 travaux/).waitFor();
  await page.getByText(/pas pour ce seul objectif/).waitFor();
  await shot(page, 'goal');
});

test('at the limit, a matter that waits is not said to be in hand', async () => {
  const caps = [{ agent: null, works: 1 }];
  expect((await ada.put(`${c.api}/caps`, { zone: 'Europe/Paris', caps })).status).toBe(200);
  // One of them opens on her page; the other is told beside it.
  await say('Un pont');
  await say('Une passerelle');
  await page.goto(`${s.world.url}${c.at}/agents/${nora}?beside=about`);
  await page.getByText('Attend : plafond du mois atteint').first().waitFor();
  expect(await page.getByText('Au travail').count()).toBe(0);
});

test('an address cut short opens the first page of the administration', async () => {
  await page.goto(`${s.world.url}${c.at}/administration?show=age`);
  await page.getByText(ada.email).first().waitFor();
});
