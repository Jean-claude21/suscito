/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let bea: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let page: Page;
let hers: Page;
let project: string;
const teams: Record<string, string> = {};
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  await p.waitForTimeout(250);
  if (shots) await p.screenshot({ path: `${shots}/${name}.png` });
};
const nothingOver = async (p: Page) =>
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
const second = (p: Page) => p.locator('#second');
const drawing = (p: Page) => p.getByRole('region', { name: 'L’entreprise dessinée' });
const panel = (p: Page, name: string) => p.getByRole('complementary', { name });

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('Ada', 'fr');
  bea = await s.world.person('Bea', 'fr');
  c = await s.company(ada);
  await s.world.machine(ada);
  await s.world.join(c.api, ada, bea, 'member');
  const { agents } = (await ada.get(`${c.api}/work`)).body;
  const [nora, basile] = ['Nora', 'Basile'].map(
    (name) => agents.find((a: any) => a.definition.name === name).id as string,
  ) as [string, string];
  const person = (p: Person) => ({ kind: 'person', id: p.id });
  const agent = (id: string) => ({ kind: 'agent', id });
  const role = (name: string, who: string) => ({ id: randomUUID(), name, who });
  for (const [name, members, lead, roles] of [
    ['Direction', [person(ada)], ada.id, [role('Dirigeante', ada.id)]],
    ['Marketing', [agent(nora)], nora, [role('Accueil et rédaction', nora)]],
    [
      'Ventes',
      [person(bea), agent(basile)],
      bea.id,
      [role('Décision', bea.id), role('Devis', basile)],
    ],
  ] as const)
    teams[name] = (
      await ada.post(`${c.api}/teams`, { definition: { name, members, lead, roles } })
    ).body.id;
  const give = (
    name: string,
    team: string,
    holder: object,
    wakes: string,
    fact: string,
    title: string,
  ) =>
    ada.post(`${c.api}/attributions`, {
      enabled: true,
      team: teams[team],
      definition: {
        name,
        purpose: name,
        holder,
        wake: { facts: [wakes] },
        result: { fact, title, fields: [{ kind: 'text', key: 'text', label: 'Texte' }] },
      },
    });
  await give(
    'Accueillir un contact',
    'Marketing',
    agent(nora),
    'message',
    'contact',
    'Contact reçu',
  );
  await give('Préparer un devis', 'Ventes', agent(basile), 'contact', 'quote', 'Devis prêt');
  page = await s.open(`${c.at}/company`, { as: ada });
  hers = await s.open(`${c.at}/diagram`, { as: bea });
}, 60_000);
afterAll(async () => {
  if (shots) await s.see(shots, 'left');
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('1, 2 and 3. a circle, then branches as soon as one team depends on another, on every screen', async () => {
  // The place opens on the drawing.
  await page.getByRole('heading', { level: 1, name: 'Organigramme' }).waitFor();
  await page.getByText(/se dessine en cercle/).waitFor();
  await drawing(page).getByText('Contact reçu').waitFor();
  expect(await drawing(page).locator('path.flow').count()).toBe(1);
  await shot(page, 'circle');
  for (const name of ['Marketing', 'Ventes']) {
    await drawing(page)
      .getByRole('button', { name: new RegExp(`^${name}`) })
      .click();
    await panel(page, name).getByLabel('Dépend de').selectOption({ label: 'Direction' });
  }
  await page.getByText(/se dessine en branches/).waitFor();
  await expect.poll(() => drawing(page).locator('path.w:not(.flow)').count()).toBe(2);
  const beside = panel(page, 'Ventes');
  await beside.getByText('de l’équipe Marketing').waitFor();
  await beside.getByText('Rien à une autre équipe.').waitFor();
  await shot(page, 'tree');
  // Hers followed, without a gesture.
  await hers.getByText(/se dessine en branches/).waitFor();
  // Who does not manage reads: nothing there is to be changed.
  await drawing(hers)
    .getByRole('button', { name: /^Ventes/ })
    .click();
  await panel(hers, 'Ventes').getByText('Dépend de Direction').waitFor();
  expect(await panel(hers, 'Ventes').getByRole('combobox').count()).toBe(0);
  await page.getByRole('button', { name: 'Cacher les échanges' }).click();
  expect(await drawing(page).locator('path.flow').count()).toBe(0);
  await page.getByRole('button', { name: 'Montrer les échanges' }).click();
});

test('4. linking two teams is work, already placed and already woken', async () => {
  await panel(page, 'Ventes').getByRole('button', { name: 'Relier à une autre équipe' }).click();
  const box = page.getByRole('dialog');
  await box.getByLabel('À l’équipe').selectOption({ label: 'Marketing' });
  await shot(page, 'link');
  await box.getByRole('button', { name: 'Dire ce qu’elle en fait' }).click();
  await page.getByLabel('Que faut-il faire ?').fill('Remercier le client');
  await page.getByLabel('Quand est-ce bien fait ?').fill('Écrire un mot.');
  await page
    .getByRole('group', { name: 'Qui s’en charge ?' })
    .getByRole('button', { name: 'Nora' })
    .click();
  await page.getByLabel('Que doit-il fournir ?').fill('Client remercié');
  await page.getByRole('main').getByText('Devis prêt').first().waitFor();
  await page.getByRole('button', { name: 'Ajouter au schéma' }).click();
  await page.waitForURL(/view=how/);
  const { attributions } = (await ada.get(`${c.api}/work`)).body;
  const made = attributions.find((a: any) => a.definition.name === 'Remercier le client');
  expect(made).toMatchObject({ team: teams.Marketing, definition: { wake: { facts: ['quote'] } } });
});

test('5. how: a lane for each team, who holds each, and one event followed', async () => {
  const sheet = page.getByRole('region', { name: 'Schéma de l’entreprise' });
  await sheet.getByRole('link', { name: /^Marketing/ }).waitFor();
  await sheet.getByRole('link', { name: /Préparer un devis.*Basile/ }).waitFor();
  await page.getByRole('button', { name: 'Suivre un événement' }).click();
  await expect
    .poll(() => page.getByRole('complementary').getByRole('listitem').count())
    .toBeGreaterThanOrEqual(3);
  await shot(page, 'how');
  await page.getByRole('button', { name: 'Suivre un événement' }).click();
  await page.getByRole('button', { name: 'En direct' }).click();
  await page.getByRole('heading', { name: /./, level: 2 }).last().waitFor();
  await shot(page, 'live');
  await page.getByRole('button', { name: 'Qui', exact: true }).click();
  await expect.poll(() => drawing(page).locator('path.flow').count()).toBe(2);
});

test('6 and 8. a project: an aim, people of several teams, steps', async () => {
  await page.getByRole('main').getByRole('button', { name: 'Nouveau projet' }).first().click();
  const box = page.getByRole('dialog');
  await box.getByLabel('Nom du projet').fill('Salon du bois');
  expect(await box.getByRole('button', { name: 'Enregistrer' }).isDisabled()).toBe(true);
  await box.getByLabel('Ce qu’on veut atteindre').fill('Repartir avec 20 contacts sérieux');
  await box.getByLabel('À atteindre').fill('20');
  await box.getByLabel('Mesuré en').fill('contacts');
  for (const name of ['Bea', 'Nora'])
    await box.getByRole('checkbox', { name: new RegExp(name) }).check();
  await box.getByLabel('Rôle de Bea dans le projet').fill('Accueil sur le stand');
  await box.getByLabel('Rôle de Nora dans le projet').fill('Message du stand');
  await box.getByLabel('Responsable').selectOption({ label: 'Bea' });
  await shot(page, 'project-form');
  await box.getByRole('button', { name: 'Enregistrer' }).click();
  const main = page.getByRole('main');
  await main.getByRole('heading', { level: 1, name: 'Salon du bois' }).waitFor();
  project = page.url().split('/').at(-1)!;
  for (const [name, who, by] of [
    ['Réserver le stand', 'Bea', '2027-02-01'],
    ['Écrire le message', 'Nora', '2027-02-15'],
  ] as const) {
    await main.getByRole('button', { name: 'Ajouter une étape' }).click();
    await box.getByLabel('Ce qu’il faut faire').fill(name);
    await box.getByLabel('Qui s’en charge').selectOption({ label: who });
    await box.getByLabel('Pour le', { exact: true }).fill(by);
    await box.getByRole('button', { name: 'Enregistrer' }).click();
    await main.getByRole('checkbox', { name: new RegExp(name) }).waitFor();
  }
  await page.reload();
  await main.getByText('Prochaine : Réserver le stand.').waitFor();
  await main.getByText('Accueil sur le stand').waitFor();
  await main.getByRole('link', { name: 'Marketing' }).waitFor();
  await shot(page, 'project');

  // Whoever has a step ticks it; the other screen follows.
  await second(hers).getByRole('link', { name: 'Salon du bois' }).click();
  await hers.getByRole('checkbox', { name: /Réserver le stand/ }).click();
  await main.getByText('1 sur 2. Prochaine : Écrire le message.').waitFor();
});

test('9 and 10. everyone with their roles and projects; a project is pinned and found', async () => {
  await second(page).getByRole('link', { name: 'Personnes et agents' }).click();
  const row = page.getByRole('row').filter({ hasText: 'Bea' });
  await row.getByText('Décision').waitFor();
  await row.getByRole('link', { name: 'Ventes' }).waitFor();
  await row.getByText('Accueil sur le stand').waitFor();
  await shot(page, 'people');
  await page.getByRole('main').getByRole('button', { name: 'Agents' }).click();
  expect(await row.count()).toBe(0);
  await second(page).getByRole('button', { name: 'Épingler « Salon du bois »' }).click();
  await page.locator('#side').getByRole('link', { name: 'Salon du bois' }).waitFor();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('salon');
  await page.keyboard.press('Enter');
  await page.waitForURL(`**/projects/${project}`);
  // On the drawing, it lights those it gathers.
  await second(page).getByRole('link', { name: 'Organigramme' }).click();
  await page
    .getByRole('main')
    .getByRole('button', { name: /^Salon du bois/ })
    .click();
  await expect.poll(() => drawing(page).locator('.org-c.off').count()).toBe(1);
  await shot(page, 'project-on');
});

test('12. small, dark, in English, on a phone', async () => {
  const tablet = await s.open(`${c.at}/diagram`, {
    as: ada,
    lang: 'en',
    theme: 'dark',
    size: { width: 1024, height: 768 },
  });
  await tablet.getByRole('heading', { level: 1, name: 'Organisation chart' }).waitFor();
  await nothingOver(tablet);
  await shot(tablet, 'tablet');
  await tablet.goto(`${s.world.url}${c.at}/projects/${project}`);
  await tablet.getByText('Next: Écrire le message.').waitFor();
  await nothingOver(tablet);
  await shot(tablet, 'tablet-project');
  const phone = await s.open(`${c.at}/company`, { as: ada, size: PHONE, theme: 'dark' });
  await shot(phone, 'phone-list');
  await second(phone).getByRole('link', { name: 'Organigramme' }).click();
  const main = phone.getByRole('main');
  await main.getByRole('button', { name: /^Ventes/ }).waitFor();
  await nothingOver(phone);
  await shot(phone, 'phone-org');
  await main.getByRole('button', { name: /^Ventes/ }).click();
  await panel(phone, 'Ventes').getByText('de l’équipe Marketing').waitFor();
  await nothingOver(phone);
  await shot(phone, 'phone-team');
  for (const [at, name] of [
    [`projects/${project}`, 'phone-project'],
    ['teams', 'phone-people'],
    ['diagram?view=how', 'phone-how'],
  ] as const) {
    await phone.goto(`${s.world.url}${c.at}/${at}`);
    await main.getByRole('heading', { level: 1 }).waitFor();
    await nothingOver(phone);
    await shot(phone, name);
  }
});

test('a project over leaves the bar, and comes back', async () => {
  await second(page).getByRole('link', { name: 'Salon du bois' }).click();
  await page.getByRole('button', { name: 'Terminer' }).click();
  await second(page).getByRole('link', { name: 'Salon du bois' }).waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Rouvrir' }).click();
  await second(page).getByRole('link', { name: 'Salon du bois' }).waitFor();
});
