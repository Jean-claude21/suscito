import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let page: Page;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  await p.waitForTimeout(250);
  if (shots) await p.screenshot({ path: `${shots}/${name}.png` });
};
const nothingOver = async (p: Page) =>
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
const team = async (name: string) =>
  (await ada.get(`${c.api}/work`)).body.teams.find(
    (g: { definition: { name: string } }) => g.definition.name === name,
  );

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('Ada', 'fr');
  c = await s.company(ada);
  await s.world.machine(ada);
  page = await s.open(`${c.at}/teams`, { as: ada });
}, 60_000);
afterAll(async () => {
  if (shots) await s.see(shots, 'left');
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('1. a team above, one below it, who leads, what it aims at', async () => {
  const box = page.getByRole('dialog');
  for (const [name, above] of [['Direction'], ['Ventes', 'Direction']] as [string, string?][]) {
    await page.goto(`${s.world.url}${c.at}/teams`);
    await page
      .locator('#second')
      .getByRole('button', { name: /^(Nouvelle|Créer une) équipe$/ })
      .click();
    await box.getByLabel('Son nom').fill(name);
    await box.getByLabel('À quoi elle sert').fill('Un devis juste sous vingt-quatre heures.');
    if (above) {
      await box.getByLabel('Dépend de').selectOption({ label: above });
      await box.getByRole('checkbox', { name: /Nora/ }).check();
    }
    await box.getByRole('checkbox', { name: /Ada/ }).check();
    await box.getByLabel('Responsable').selectOption({ label: 'Ada' });
    if (above) await shot(page, 'form');
    await box.getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByRole('heading', { level: 1, name }).waitFor();
  }
  const main = page.getByRole('main');
  await main.getByText('Pas encore d’objectif.').waitFor();
  await main.getByRole('link', { name: 'Fixer un objectif' }).waitFor();
  // One written as a sentence, before goals counted records: it is still corrected in place.
  const { id, definition } = await team('Ventes');
  const old = { text: 'Garder des clients', now: 0, unit: '' };
  await ada.post(`${c.api}/teams`, { id, definition: { ...definition, objective: old } });
  await main.getByRole('button', { name: 'Modifier l’objectif' }).click();
  await box.getByLabel('Ce que l’équipe veut atteindre').fill('Garder 60 clients qui reviennent');
  await box.getByLabel('À atteindre').fill('soixante');
  await box.getByText('Écrivez des nombres').waitFor();
  expect(await box.getByRole('button', { name: 'Enregistrer' }).isDisabled()).toBe(true);
  await box.getByLabel('À atteindre').fill('60');
  await box.getByLabel('Mesuré en').fill('clients');
  await box.getByLabel('Aujourd’hui').fill('41');
  await box.getByLabel('Pour le').fill('2027-12-31');
  await shot(page, 'objective');
  await box.getByRole('button', { name: 'Enregistrer' }).click();
  await main.getByText('41 sur 60 clients, pour le 31 décembre 2027').waitFor();
  expect(await main.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('68');
  await page.reload();
  await main.getByText('41 sur 60 clients').waitFor();
  await main.getByRole('link', { name: 'Direction' }).click();
  await main.getByRole('link', { name: 'Ventes' }).waitFor();
});

test('4, 5 and 7. a role, what it answers for, and who takes it over', async () => {
  const { id } = await team('Ventes');
  await page.goto(`${s.world.url}${c.at}/teams/${id}?show=about`);
  const main = page.getByRole('main');
  const box = page.getByRole('dialog');
  await main.getByRole('button', { name: 'Ajouter un rôle' }).click();
  await box.getByLabel('Nom du rôle').fill('Relances');
  await box.getByLabel('Ce qu’on y fait').fill('Rappeler avec tact, sans jamais insister.');
  await box.getByLabel('Qui le tient').selectOption({ label: 'Nora' });
  await box.getByRole('button', { name: 'Enregistrer' }).click();
  const row = main.getByRole('listitem').filter({ hasText: 'Relances' });
  await row.getByText('Aucune attribution pour ce rôle.').waitFor();
  await row.getByRole('link', { name: 'Confier une attribution' }).click();
  await page.getByLabel('Que faut-il faire ?').fill('Relancer un client');
  await page.getByLabel('Quand est-ce bien fait ?').fill('Écrire un message court.');
  await page.getByLabel('Ajouter un réveil').selectOption('message');
  expect(
    await page
      .getByLabel('Pour quel rôle')
      .evaluate((e: HTMLSelectElement) => e.selectedOptions[0]!.text),
  ).toBe('Relances, Ventes');
  await page.getByLabel('Que doit-il fournir ?').fill('Relance prête');
  await shot(page, 'attribution');
  await page.getByRole('button', { name: 'Ajouter au schéma' }).click();
  await page.waitForURL(/diagram\?view=how$/);
  await page.goto(`${s.world.url}${c.at}/teams/${id}?show=about`);
  await row.getByRole('link', { name: /Relancer un client/ }).waitFor();

  // Left to no one: refused, and it says what stands in the way.
  await row.getByRole('button', { name: 'Modifier Relances' }).click();
  await box.getByLabel('Qui le tient').selectOption('');
  await box.getByRole('button', { name: 'Enregistrer' }).click();
  await box.getByText('Ce rôle répond de « Relancer un client »').waitFor();
  expect(s.complaints.splice(0)).toEqual([expect.stringContaining('409')]);
  await box.getByLabel('Qui le tient').selectOption({ label: 'Basile (entrera dans l’équipe)' });
  await box.getByText('1 attribution passera à Basile').waitFor();
  await shot(page, 'role');
  await box.getByRole('button', { name: 'Enregistrer' }).click();
  await row.getByRole('link', { name: 'Basile' }).waitFor();
  const { teams, attributions, agents } = (await ada.get(`${c.api}/work`)).body;
  const basile = agents.find(
    (a: { definition: { name: string } }) => a.definition.name === 'Basile',
  ).id;
  const sales = teams.find((g: { id: string }) => g.id === id);
  expect(sales.definition.members.map((m: { id: string }) => m.id)).toContain(basile);
  expect(
    attributions.find(
      (a: { definition: { name: string } }) => a.definition.name === 'Relancer un client',
    ),
  ).toMatchObject({ team: id, definition: { holder: { id: basile } } });
  await main.getByRole('button', { name: 'Ajouter un rôle' }).click();
  await box.getByLabel('Nom du rôle').fill('Décision');
  await box.getByLabel('Qui le tient').selectOption({ label: 'Ada' });
  await box.getByRole('button', { name: 'Enregistrer' }).click();
  await main.getByText('Décision').waitFor();
  await shot(page, 'team');
  await nothingOver(page);
});

test('9. beside every name: what they do, and where', async () => {
  const about = page.getByRole('complementary', { name: 'À côté' });
  await page.getByRole('main').getByRole('link', { name: 'Basile' }).first().click();
  await about.getByRole('link', { name: 'Ventes Relances' }).waitFor();
  await about.getByRole('link', { name: /Relancer un client/ }).waitFor();
  await shot(page, 'agent');
  await page.goto(`${s.world.url}${c.at}/teams`);
  const main = page.getByRole('main');
  const row = main.getByRole('row').filter({ hasText: 'Basile' });
  await row.getByText('Relances').waitFor();
  await row.getByRole('link', { name: 'Ventes' }).waitFor();
  await shot(page, 'teams');
  // In a talk of several, the role is beside the name.
  const { id } = await team('Ventes');
  await page.goto(`${s.world.url}${c.at}/teams/${id}`);
  await page.getByRole('textbox').fill('Où en sont les relances, @Basile ?');
  await page.getByRole('textbox').press('Escape');
  await page.getByRole('textbox').press('Enter');
  const log = page.getByRole('log');
  await log.getByText('Relances', { exact: true }).waitFor();
  await shot(page, 'talk');
});

test('12. dark, on a phone and in between, in English', async () => {
  const { id } = await team('Ventes');
  for (const [size, name, theme] of [
    [PHONE, 'phone', 'dark'],
    [{ width: 1024, height: 800 }, 'middle', 'dark'],
    [PHONE, 'phone-light', 'light'],
  ] as const) {
    const p = await s.open(`${c.at}/teams/${id}?show=about`, { as: ada, size, theme, lang: 'en' });
    await p.getByRole('heading', { name: 'Roles' }).waitFor();
    await nothingOver(p);
    await shot(p, `team-${name}`);
    if (name !== 'phone') continue;
    await p.getByRole('button', { name: 'Change Relances' }).click();
    await p.getByRole('dialog').getByLabel('Who holds it').waitFor();
    await nothingOver(p);
    await shot(p, 'role-phone');
  }
});
