import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { firm, fits, shot, tasks } from './firm.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let bea: Person;
let f: Awaited<ReturnType<typeof firm>>;
let page: Page;
const second = (p: Page) => p.locator('#second');
const lines = (p: Page) => second(p).locator('.in2').getByRole('link').allTextContents();
const everyone = { kind: 'everyone', id: '' };
const right = (who: object, name: string, level: string | null) =>
  ada.put(`${f.api}/rights`, { who, page: f.model(name), level });

beforeAll(async () => {
  if (process.env.SHOTS) await mkdir(process.env.SHOTS, { recursive: true });
  s = await createStage();
  [ada, bea] = await Promise.all([s.world.person('Ada', 'fr'), s.world.person('Bea', 'fr')]);
  f = await firm(s, ada, ['projects', 'events', 'equipment', 'spending', 'hiring']);
  await s.world.join(f.api, ada, bea, 'member');
  await tasks(f, ada.id);
  page = await s.open(`${f.at}/apps`, { as: ada });
}, 90_000);
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'left');
  await s.stop();
  expect(s.complaints).toEqual([]);
});

describe('applications', () => {
  it('1. one line each, with what waits there, and nothing else', async () => {
    const shelf = page.locator('.shelf > li');
    await shelf.first().waitFor();
    expect(await shelf.count()).toBe(6);
    // What a visitor asked waits in the application whose work prepared the answer.
    expect(await page.locator('.sha-w:not(.none)').count()).toBe(1);
    expect(await second(page).count()).toBe(0);
    await shot(page, 'shelf');
    await fits(page);
  });

  it('2. open, it shows its pages only; mouse, keyboard and phone go back to the list', async () => {
    await page.locator('.sha-a', { hasText: 'Projets et tâches' }).click();
    await page.getByRole('heading', { level: 1, name: 'Accueil' }).waitFor();
    expect(await lines(page)).toEqual(['Accueil', 'Tâches', 'Planning', 'Projets']);
    await shot(page, 'home');
    await second(page).getByRole('link', { name: 'Applications' }).focus();
    await page.keyboard.press('Enter');
    await page.locator('.shelf').waitFor();

    const phone = await s.open(`${f.at}/apps`, { as: ada, size: PHONE });
    await phone.locator('.shelf').waitFor();
    await shot(phone, 'shelf-phone');
    await phone.locator('.sha-a', { hasText: 'Projets et tâches' }).tap();
    await phone.locator('.ptabs').getByRole('link', { name: 'Tâches' }).tap();
    await phone.getByRole('heading', { level: 1, name: /Tâches/ }).waitFor();
    await shot(phone, 'steps-phone');
    await phone.locator('#top').getByRole('link', { name: 'Applications' }).tap();
    await phone.locator('.shelf').waitFor();
    await phone.context().close();
  });

  it('4. each of the eight purposes opens and serves', async () => {
    const open = async (app: string, name: string) => {
      await page.goto(`${s.world.url}${f.at}/apps/${f.apps[app]}`);
      await second(page).getByRole('link', { name, exact: true }).click();
      await page.getByRole('heading', { level: 1, name, exact: true }).waitFor();
    };
    // Home: what waits, then the figures.
    await open('projects', 'Accueil');
    await page.locator('.vw-chart, .vw-fig, .vw-tile').first().waitFor();
    await fits(page);
    // Steps: a card goes forward.
    await open('projects', 'Tâches');
    // Each step brings its cards by itself.
    await expect.poll(() => page.locator('.vw-card').count()).toBe(8);
    await page.getByRole('combobox', { name: /Signer le bail/ }).selectOption({ label: 'Fait' });
    await page
      .getByRole('region', { name: 'Fait', exact: true })
      .getByText('Signer le bail')
      .waitFor();
    await shot(page, 'steps');
    await fits(page);
    await open('projects', 'Planning');
    await page.getByText('Former l’équipe').first().waitFor();
    await shot(page, 'plan');
    await fits(page);
    // List: one searches, opens beside, and the table is one gesture away.
    await open('projects', 'Projets');
    await page.locator('.vw-lines').getByText('Changer de local').click();
    await page.getByRole('article', { name: 'Changer de local' }).waitFor();
    await shot(page, 'list');
    await fits(page);
    await page.getByRole('button', { name: 'Table', exact: true }).click();
    await expect.poll(() => page.locator('tbody tr').count()).toBe(2);
    await shot(page, 'list-table');
    await open('events', 'Calendrier');
    await page.locator('.vw-day').first().waitFor();
    await shot(page, 'calendar');
    await open('events', 'Images');
    await shot(page, 'gallery');

    // Results and form are added by whoever manages.
    const id = f.apps.projects!;
    const add = async (aim: string, name: string) =>
      (
        await ada.post(`${f.api}/apps/${id}/change`, {
          do: 'page.add',
          aim,
          name,
          model: f.model('Tâches du projet'),
        })
      ).body.page as string;
    await add('results', 'Chiffres');
    await add('form', 'Demander');
    await open('projects', 'Chiffres');
    await page.locator('.vw-chart, .vw-fig, .vw-tile').first().waitFor();
    await shot(page, 'results');
    await open('projects', 'Demander');
    await page.getByLabel('Tâche', { exact: true }).fill('Poser les affiches');
    await shot(page, 'form');
    await fits(page);
    await page.getByRole('main').locator('form button[type=submit]').click();
    await page.getByText('1 fiche envoyée.').waitFor();
    expect(await page.getByLabel('Tâche', { exact: true }).inputValue()).toBe('');
  });

  it('5. what sets it is for whoever manages', async () => {
    const hers = await s.open(`${f.at}/apps/${f.apps.projects}`, { as: bea });
    await hers.getByRole('heading', { level: 1, name: 'Accueil' }).waitFor();
    expect(await hers.getByRole('link', { name: 'Configurer' }).count()).toBe(0);
    await hers.goto(`${s.world.url}${f.at}/setup/${f.apps.projects}/pages`);
    await hers.getByText('Votre rôle ne permet pas ce geste.').first().waitFor();
    expect((await bea.get(`${f.api}/apps/${f.apps.projects}`)).status).toBe(403);
    await hers.context().close();
  });

  it('3. a page closed is not there; alone, one arrives in it; none, whom to ask is said', async () => {
    await ada.put(`${f.api}/rights`, { who: everyone, page: '*', level: 'none' });
    await right(everyone, 'Tâches du projet', 'write');
    const hers = await s.open(`${f.at}/apps`, { as: bea });
    await hers.getByRole('heading', { level: 1, name: 'Accueil' }).waitFor();
    expect(await lines(hers)).toEqual(['Accueil', 'Tâches', 'Planning', 'Chiffres', 'Demander']);
    expect(await second(hers).getByRole('link', { name: 'Applications' }).count()).toBe(0);
    await shot(hers, 'only');
    await right(everyone, 'Tâches du projet', null);
    // What was open says so, then the list says whom to ask.
    await hers.getByText(/elle ne vous est pas ouverte/).waitFor();
    await hers.goto(`${s.world.url}${f.at}/apps`);
    await hers.getByText('Aucune application ne vous est encore ouverte').waitFor();
    await hers.getByText(/Ada décide/).waitFor();
    await shot(hers, 'none');
    await fits(hers);
    await ada.put(`${f.api}/rights`, { who: everyone, page: '*', level: null });
    await hers.locator('.shelf').waitFor();
    await hers.context().close();
    s.complaints.splice(0);
  });

  it('12. alone in its tab: its name, its rights, and one gesture back', async () => {
    const link = page.getByRole('link', { name: 'Ouvrir Projets et tâches dans un onglet' });
    await page.goto(`${s.world.url}${f.at}/apps`);
    const [tab] = await Promise.all([page.context().waitForEvent('page'), link.click()]);
    await tab.getByRole('heading', { level: 1, name: 'Accueil' }).waitFor();
    await expect.poll(() => tab.title()).toBe('Projets et tâches');
    expect(await tab.locator('#side').count()).toBe(0);
    await shot(tab, 'alone');
    await second(tab).getByRole('link', { name: 'Projets', exact: true }).click();
    await tab.reload();
    await tab.getByRole('heading', { level: 1, name: 'Projets' }).waitFor();
    expect(await tab.locator('#side').count()).toBe(0);
    await fits(tab);
    await tab.getByRole('button', { name: 'Ouvrir dans Suscito' }).click();
    await tab.locator('#side').waitFor();
    // The tab it came from never changed.
    expect(await page.locator('#side').count()).toBe(1);
    await tab.close();

    const phone = await s.open(`${f.at}/alone/${f.apps.projects}`, {
      as: bea,
      size: PHONE,
      theme: 'dark',
    });
    await phone.locator('.ptabs').getByRole('link', { name: 'Tâches' }).tap();
    await shot(phone, 'alone-phone');
    expect(await phone.locator('#dock').count()).toBe(0);
    await phone.getByRole('button', { name: 'Ouvrir dans Suscito' }).tap();
    await phone.locator('#dock').waitFor();
    await phone.context().close();
  });

  it('13. a record of another application says where one comes from', async () => {
    // The task of a project leads to it: its table is shown by another application too.
    await ada.post(`${f.api}/apps/${f.apps.events}/change`, {
      do: 'page.add',
      aim: 'list',
      name: 'Tâches liées',
      model: f.model('Tâches du projet'),
    });
    await page.goto(`${s.world.url}${f.at}/apps/${f.apps.events}`);
    await second(page).getByRole('link', { name: 'Tâches liées' }).click();
    await page.locator('.vw-lines').getByText('Former l’équipe').click();
    await page
      .getByRole('article', { name: 'Former l’équipe' })
      .getByRole('link', { name: 'Ouvrir la boutique' })
      .click();
    await page.getByRole('heading', { level: 1, name: 'Ouvrir la boutique' }).waitFor();
    await shot(page, 'from');
    await page.getByRole('link', { name: 'Revenir à Événements' }).click();
    await page.getByRole('heading', { level: 1, name: 'Tâches liées' }).waitFor();
  });

  it('16. in English, dark, on a tablet', async () => {
    const tablet = await s.open(`${f.at}/apps`, {
      as: ada,
      size: { width: 1024, height: 768 },
      theme: 'dark',
      lang: 'en',
    });
    await tablet.locator('.shelf').waitFor();
    await shot(tablet, 'shelf-tablet');
    await tablet.locator('.sha-a', { hasText: 'Projets et tâches' }).click();
    await second(tablet).getByRole('link', { name: 'Projets', exact: true }).click();
    await tablet.locator('.vw-lines').waitFor();
    await shot(tablet, 'list-tablet');
    await tablet.context().close();
  });
});
