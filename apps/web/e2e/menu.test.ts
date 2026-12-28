import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let bea: Person;
let c: { id: string; api: string; at: string };
let page: Page;
let hers: Page;
let models: { id: string; name: string }[];
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  await p.waitForTimeout(250);
  if (shots) await p.screenshot({ path: `${shots}/${name}.png` });
};
const nothingOver = async (p: Page) =>
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
const side = (p: Page) => p.locator('#side');
const second = (p: Page) => p.locator('#second');
const place = (p: Page, name: string | RegExp) =>
  side(p).getByRole('navigation').getByRole('link', { name });

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('Ada', 'fr');
  bea = await s.world.person('Bea', 'fr');
  const { body } = await ada.post('/v1/companies', { name: 'Maison Colibri' });
  c = { id: body.id, api: `/v1/c/${body.id}`, at: `/c/${body.id}` };
  const { body: file } = await ada.get(`${c.api}/apps/ready/content-team`);
  await ada.post(`${c.api}/apps`, { file });
  await s.world.join(c.api, ada, bea, 'member');
  await ada.post(`${c.api}/changes`, {
    ops: ['Clients', 'Commandes'].map((name) => ({
      kind: 'model.create',
      name,
      fields: [{ kind: 'text', key: 'title', label: 'Nom' }],
    })),
  });
  models = (await ada.get(`${c.api}/models`)).body;
  await s.world.machine(ada);
  await ada.post(`${c.api}/talks`, {
    with: [{ kind: 'person', id: bea.id }],
    title: 'Salon de mars',
    group: true,
    text: 'On se voit demain ?',
  });
  page = await s.open(`${c.at}/today`, { as: ada });
  hers = await s.open(`${c.at}/today`, { as: bea });
}, 60_000);
afterAll(async () => {
  if (shots) await s.see(shots, 'left');
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('1. four places, what one pinned, and the settings apart', async () => {
  const names = await side(page).getByRole('navigation').getByRole('link').allTextContents();
  expect(names).toEqual([
    'Aujourd’hui',
    'Discussions',
    'Applications',
    'Entreprise',
    'Administration',
  ]);
  await place(hers, 'Entreprise').waitFor();
  expect(await place(hers, 'Administration').count()).toBe(0);
  // There is nothing to choose in Today.
  expect(await second(page).count()).toBe(0);
  await shot(page, 'today');
});

test('2 and 3. every page is two gestures away, and a place opens where it was left', async () => {
  for (const [where, names] of Object.entries({
    Applications: ['Clients', 'Commandes', 'Diagramme', 'Dossiers'],
    Entreprise: ['Organigramme', 'Personnes et agents', 'Fichiers', 'Mémoire'],
    Administration: [
      'Personnes',
      'Droits',
      'Travail des agents',
      'Applications',
      'Connexions',
      'Journal',
    ],
  })) {
    await place(page, where).click();
    for (const name of names) {
      const link = second(page).getByRole('link', { name, exact: true });
      await link.click();
      await second(page).locator(`a[aria-current=page]`, { hasText: name }).waitFor();
      await page.getByRole('heading', { level: 1 }).first().waitFor();
    }
    await shot(page, where);
    await nothingOver(page);
  }
  await place(page, 'Applications').click();
  await page.waitForURL(/\/cases$/);
  await place(page, 'Entreprise').click();
  await page.waitForURL(/\/memory$/);
  await place(page, 'Administration').click();
  await page.waitForURL(/show=journal/);
});

test('4. what is not read is counted on the place, the list and the line', async () => {
  await place(hers, /^Discussions/)
    .getByLabel('1 discussion non lue')
    .waitFor();
  await place(hers, /^Discussions/).click();
  await second(hers)
    .getByRole('button', { name: /^Groupes/ })
    .getByLabel('1 discussion non lue')
    .waitFor();
  const line = second(hers).getByRole('link', { name: /Salon de mars/ });
  await line.getByLabel('1 message non lu').waitFor();
  await shot(hers, 'talks');
  await line.click();
  await hers.getByRole('log').getByText('On se voit demain ?').waitFor();
  await line.getByLabel('1 message non lu').waitFor({ state: 'detached' });
  await second(hers)
    .getByRole('button', { name: /^Directs/ })
    .click();
  await second(hers).getByRole('link', { name: 'Ada' }).click();
  await hers.getByRole('heading', { level: 1, name: 'Ada' }).waitFor();
  await shot(hers, 'direct');
});

test('5 and 6. pinned: in the first bar, on every screen, until it is closed', async () => {
  const other = await s.open(`${c.at}/today`, { as: bea });
  await place(hers, 'Applications').click();
  await second(hers).getByRole('button', { name: 'Épingler « Clients »' }).click();
  const pinned = side(other).getByRole('navigation', { name: 'Épinglés' });
  await pinned.getByRole('link', { name: 'Clients' }).waitFor();
  await shot(hers, 'pinned');
  await place(hers, /^Discussions/).click();
  await second(hers)
    .getByRole('button', { name: /^Groupes/ })
    .click();
  await second(hers).getByRole('button', { name: 'Épingler « Salon de mars »' }).click();
  await pinned.getByRole('link', { name: 'Salon de mars' }).waitFor();
  await ada.put(`${c.api}/rights`, {
    who: { kind: 'one', id: bea.id },
    page: models.find((m) => m.name === 'Clients')!.id,
    level: 'none',
  });
  await pinned.getByRole('link', { name: 'Clients' }).waitFor({ state: 'detached' });
  await ada.put(`${c.api}/rights`, {
    who: { kind: 'one', id: bea.id },
    page: models.find((m) => m.name === 'Clients')!.id,
    level: null,
  });
  await pinned.getByRole('link', { name: 'Clients' }).click();
  await other.getByRole('heading', { level: 1, name: 'Clients' }).waitFor();
  await second(hers).getByRole('button', { name: 'Ne plus épingler « Salon de mars »' }).click();
  await pinned.getByRole('link', { name: 'Salon de mars' }).waitFor({ state: 'detached' });
  await other.context().close();
});

test('7 and 8. an application shows its pages; an empty place is not there', async () => {
  await place(page, 'Applications').click();
  const app = second(page).locator('.set').first();
  const name = (await app.getByRole('link').first().textContent())!;
  await app.getByRole('link', { name }).first().click();
  await app.locator('.under a[aria-current=page]').waitFor();
  await shot(page, 'app');
  const everyone = { kind: 'everyone', id: '' };
  await ada.put(`${c.api}/rights`, { who: everyone, page: '*', level: 'none' });
  await ada.put(`${c.api}/rights`, { who: everyone, page: 'cases', level: 'none' });
  await place(hers, 'Applications').waitFor({ state: 'detached' });
  await ada.put(`${c.api}/rights`, { who: everyone, page: '*', level: null });
  await ada.put(`${c.api}/rights`, { who: everyone, page: 'cases', level: null });
  await place(hers, 'Applications').waitFor();
});

test('11. folded, it stays folded; the keyboard opens it again', async () => {
  await place(page, 'Entreprise').click();
  await page.getByRole('button', { name: 'Replier la seconde barre' }).click();
  expect(await second(page).isVisible()).toBe(false);
  await shot(page, 'folded');
  await page.reload();
  const show = page.getByRole('button', { name: 'Montrer la seconde barre' });
  await show.focus();
  await page.keyboard.press('Enter');
  await second(page).waitFor();
});

test('what one adds is one gesture away, where it will be', async () => {
  await second(page).getByRole('button', { name: 'Nouvelle équipe' }).click();
  await page.getByRole('dialog').getByLabel('Son nom').fill('Atelier');
  await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await second(page).locator('a[aria-current=page]', { hasText: 'Atelier' }).waitFor();
  await place(page, 'Applications').click();
  await second(page).getByRole('button', { name: 'Nouveau tableau de bord' }).click();
  await page.getByRole('dialog').getByLabel('Nom').first().fill('La semaine');
  await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
  await second(page).locator('a[aria-current=page]', { hasText: 'La semaine' }).waitFor();
  await page.getByRole('heading', { level: 1, name: 'La semaine' }).waitFor();
  await shot(page, 'board');
});

test('10 and 12. on a phone, in the dark; on a tablet, in English', async () => {
  const phone = await s.open(`${c.at}/today`, { as: bea, size: PHONE, theme: 'dark' });
  const dock = phone.locator('#dock');
  await shot(phone, 'phone-today');
  for (const name of ['Discussions', 'Applications', 'Entreprise']) {
    await dock.getByRole('link', { name: new RegExp(`^${name}`) }).tap();
    await second(phone).waitFor();
    await nothingOver(phone);
    await shot(phone, `phone-${name}`);
  }
  await second(phone).getByRole('link', { name: 'Mémoire' }).tap();
  await phone.getByRole('heading', { level: 1, name: 'Mémoire' }).waitFor();
  expect(await second(phone).isVisible()).toBe(false);
  await shot(phone, 'phone-page');
  await phone.locator('#top').getByRole('link', { name: 'Entreprise' }).tap();
  await second(phone).waitFor();

  const tablet = await s.open(`${c.at}/apps`, {
    as: ada,
    size: { width: 1024, height: 768 },
    lang: 'en',
    theme: 'dark',
  });
  await second(tablet).getByRole('link', { name: 'Clients' }).click();
  await tablet.getByRole('heading', { level: 1, name: 'Clients' }).waitFor();
  await nothingOver(tablet);
  await shot(tablet, 'tablet');
  await place(tablet, /^Conversations/).click();
  await second(tablet).waitFor();
  await shot(tablet, 'tablet-talks');
});
