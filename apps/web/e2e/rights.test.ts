import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { until } from '../../server/test/world.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let bea: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let hers: Page;
let page: Page;
let bills: string;
let nora: string;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  await p.waitForTimeout(250);
  if (shots) await p.screenshot({ path: `${shots}/${name}.png` });
};
const nothingOver = async (p: Page) =>
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
const right = (kind: string, id: string, at: string, level: string | null) =>
  ada.put(`${c.api}/rights`, { who: { kind, id }, page: at, level });

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('Ada', 'fr');
  bea = await s.world.person('Bea', 'fr');
  c = await s.company(ada, 'Maison Colibri');
  await s.world.join(c.api, ada, bea, 'member');
  const text = (key: string, label: string) => ({ kind: 'text', key, label });
  await ada.post(`${c.api}/changes`, {
    ops: [
      {
        kind: 'model.create',
        name: 'Factures',
        fields: [text('title', 'Nom'), { kind: 'number', key: 'amount', label: 'Montant' }],
      },
    ],
  });
  const { body } = await ada.get(`${c.api}/models`);
  bills = body.find((m: { name: string }) => m.name === 'Factures').id;
  await ada.post(`${c.api}/changes`, {
    ops: ['Table de réunion', 'Bibliothèque en chêne'].map((title, i) => ({
      kind: 'record.create',
      model: bills,
      values: { title, amount: 1200 + i },
    })),
  });
  const { agents } = (await ada.get(`${c.api}/work`)).body;
  nora = agents.find((a: { definition: { name: string } }) => a.definition.name === 'Nora').id;
  await ada.post(`${c.api}/teams`, {
    definition: {
      name: 'Comptabilité',
      members: [
        { kind: 'person', id: ada.id },
        { kind: 'agent', id: nora },
      ],
    },
  });
  await ada.post(`${c.api}/teams`, {
    definition: { name: 'Ventes', members: [{ kind: 'person', id: bea.id }], lead: bea.id },
  });
  await s.world.machine(ada);
  page = await s.open(`${c.at}/administration`, { as: ada });
  hers = await s.open(`${c.at}/base/${bills}`, { as: bea });
}, 60_000);
afterAll(async () => {
  if (shots) await s.see(shots, 'left');
  await s?.stop();
  // A page closed under one's eyes answers « not found » to what was being read: that is the point.
  expect(s?.complaints.filter((line) => !/\/base\/.*404/.test(line))).toEqual([]);
});

test('1. a page is closed to all but a team; an open screen shows it at once', async () => {
  await hers.getByText('Table de réunion').waitFor();
  await page.locator('#second').getByRole('link', { name: 'Droits' }).click();
  await page.getByRole('button', { name: /^Factures/ }).waitFor();
  await shot(page, 'rights');
  await page.getByRole('button', { name: /^Factures/ }).click();
  const box = page.getByRole('dialog', { name: /Qui voit/ });
  await box.getByLabel('Accès de Tout le monde à Factures').selectOption('Aucun accès');
  await box.getByLabel('Accès de Comptabilité à Factures').selectOption('Lit et écrit');
  await hers.getByRole('heading', { name: /Factures.*ne vous est pas ouvert/ }).waitFor();
  expect(await hers.getByText('Table de réunion').count()).toBe(0);
  await until(async () => (await ada.get(`${c.api}/rights`)).body.length === 2);
  await shot(page, 'page');
  await box.getByRole('button', { name: 'Fermer' }).click();
  await page.getByText('Tout le monde : aucun accès · Comptabilité : lit et écrit').waitFor();
});

test('2. it is asked for, opened, and opens without reloading', async () => {
  await hers.getByRole('textbox', { name: /Pourquoi/ }).fill('Pour relancer mes clients');
  await shot(hers, 'closed');
  await hers.getByRole('button', { name: 'Demander l’accès' }).click();
  await hers.getByText('Votre demande est partie').waitFor();

  await page
    .getByRole('link', { name: /^Aujourd/ })
    .first()
    .click();
  const card = page.getByRole('article', { name: /Bea demande à voir/ });
  if (!(await card.getByText('Pour relancer mes clients').count()))
    await card.getByRole('button').first().click();
  await card.getByText('Pour relancer mes clients').waitFor();
  await shot(page, 'asked');
  await card.getByRole('button', { name: 'Ouvrir l’accès' }).click();
  await hers.getByText('Table de réunion').waitFor();
  expect(await hers.getByRole('button', { name: 'Fiche', exact: true }).count()).toBe(0);
  await hers.getByText('Table de réunion').click();
  await hers.getByRole('link', { name: 'Ouvrir en grand' }).waitFor();
  expect(await hers.getByRole('button', { name: 'Corriger' }).count()).toBe(0);
  await shot(hers, 'read-only');
});

test('3. what someone sees and why; what an agent would answer them', async () => {
  await page.goto(`${s.world.url}${c.at}/administration`);
  await page.getByRole('button', { name: 'Ce que voit Bea' }).click();
  const box = page.getByRole('dialog', { name: 'Ce que voit Bea' });
  await box.getByText('Réglé en particulier', { exact: true }).waitFor();
  await shot(page, 'person');
  await box.getByLabel('Accès de Bea à Factures').selectOption('Sans règle à part');
  await box.getByText('Réglé pour tout le monde', { exact: true }).waitFor();
  await box.getByRole('button', { name: 'Fermer' }).click();

  await page.locator('#second').getByRole('link', { name: 'Droits' }).click();
  await page.getByLabel('Si cette personne').selectOption('Bea');
  await page.getByLabel('demande à cet agent').selectOption('Nora');
  await page.getByLabel('de montrer').selectOption('Factures');
  await page.getByText(/est fermé à Bea \(Réglé pour tout le monde\)/).waitFor();
  await shot(page, 'check');
  await page.getByLabel('Si cette personne').selectOption('Ada');
  await page.getByText(/Nora répond à Ada/).waitFor();
});

test('3b. a link to a closed page says so, and asks for nothing', async () => {
  const bill = (await ada.post(`${c.api}/records/list`, { model: bills })).body.records[0].id;
  const visits = randomUUID();
  const made = await ada.post(`${c.api}/changes`, {
    ops: [
      {
        kind: 'model.create',
        id: visits,
        name: 'Visites',
        fields: [
          { kind: 'text', key: 'title', label: 'Nom' },
          { kind: 'link', key: 'bill', label: 'Facture', model: bills },
        ],
      },
      { kind: 'record.create', model: visits, values: { title: 'Passage', bill } },
    ],
  });
  const visit = made.body.effects.at(-1).id;
  const asked: string[] = [];
  hers.on('request', (r) => asked.push(r.url()));
  await hers.goto(`${s.world.url}${c.at}/base/${visits}/${visit}`);
  await hers.getByText('Fiche réservée ou supprimée').waitFor();
  expect(asked.filter((url) => url.includes(bill))).toEqual([]);
});

test('4. in a group, the answer goes in private and the others learn only that', async () => {
  const group = await ada.post(`${c.api}/talks`, {
    with: [
      { kind: 'person', id: bea.id },
      { kind: 'agent', id: nora },
    ],
    title: 'Fin de mois',
    group: true,
  });
  await hers.goto(`${s.world.url}${c.at}/talks/${group.body.id}`);
  await page.goto(`${s.world.url}${c.at}/talks/${group.body.id}`);
  await page
    .getByRole('textbox', { name: /Écrire/ })
    .fill(`@Nora USE list_records {"model":"${bills}"}`);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Envoyer' }).click();
  await page.getByText('La réponse vous attend en privé').waitFor();
  await hers.getByRole('log').getByText('Réponse en privé à Ada.').waitFor();
  await shot(page, 'aside');
  await shot(hers, 'aside-others');
  expect(await hers.getByText('Table de réunion').count()).toBe(0);
  await page.getByRole('link', { name: 'Lire la réponse' }).click();
  await page
    .getByRole('log')
    .getByText(/Table de réunion/)
    .waitFor();
});

test('5. seen as someone: their screen, nothing to change, and the way back', async () => {
  await page.goto(`${s.world.url}${c.at}/administration`);
  await page.getByRole('button', { name: 'Ce que voit Bea' }).click();
  await page.getByRole('button', { name: 'Voir comme Bea' }).click();
  await page.getByText('Vu comme Bea').waitFor();
  const side = page.locator('#side');
  await side.getByRole('link', { name: 'Administration' }).waitFor({ state: 'detached' });
  await shot(page, 'seen-as');
  await side.getByRole('link', { name: 'Applications' }).click();
  // The only application open to them: they are in it at once.
  await page.locator('#second').getByRole('link', { name: 'Contacts' }).waitFor();
  expect(await page.getByRole('link', { name: 'Factures' }).count()).toBe(0);
  await page.reload();
  await page.getByText('Vu comme Bea').waitFor();
  await page.getByRole('button', { name: 'Revenir à mon compte' }).click();
  await page.getByRole('heading', { level: 1, name: 'Personnes' }).waitFor();
  await page.locator('#second').getByRole('link', { name: 'Toutes les tables' }).click();
  await page.getByRole('link', { name: 'Factures' }).waitFor();
});

test('6. who leads a team shapes it, without touching who is in it', async () => {
  const { teams } = (await bea.get(`${c.api}/work`)).body;
  const at = (name: string) =>
    `${s.world.url}${c.at}/teams/${teams.find((g: { definition: { name: string } }) => g.definition.name === name).id}`;
  await hers.goto(`${at('Ventes')}?show=about`);
  await hers.getByRole('button', { name: 'Modifier', exact: true }).click();
  const box = hers.getByRole('dialog');
  await box.getByLabel('À quoi elle sert').fill('Répondre dans la journée');
  expect(await box.getByLabel('Son nom').isDisabled()).toBe(true);
  expect(await box.getByRole('checkbox').count()).toBe(0);
  await shot(hers, 'lead');
  await box.getByRole('button', { name: 'Enregistrer' }).click();
  await box.waitFor({ state: 'detached' });
  await hers.getByText('Répondre dans la journée').waitFor();
  expect(await hers.getByRole('button', { name: 'Supprimer' }).count()).toBe(0);
  // A team one is not in shows who it is, not what it says.
  await hers.goto(at('Comptabilité'));
  await hers.getByRole('heading', { level: 1, name: 'Comptabilité' }).waitFor();
  expect(await hers.getByRole('button', { name: 'Discussion' }).count()).toBe(0);
  expect(await hers.getByRole('button', { name: 'Modifier', exact: true }).count()).toBe(0);
});

test('7. the cases are a page too', async () => {
  await right('everyone', '', 'cases', 'none');
  await hers.goto(`${s.world.url}${c.at}/diagram`);
  await hers.locator('#second').waitFor();
  await hers
    .locator('#second')
    .getByRole('link', { name: 'Dossiers' })
    .waitFor({ state: 'detached' });
  await hers.goto(`${s.world.url}${c.at}/cases`);
  await hers.getByRole('heading', { name: /Dossiers.*ne vous est pas ouvert/ }).waitFor();
  await right('everyone', '', 'cases', null);
  await hers.getByRole('heading', { level: 1, name: 'Dossiers' }).waitFor();
});

test('8. on a phone, in the dark, in English', async () => {
  await right('one', bea.id, bills, 'mine');
  for (const [name, size, lang, theme] of [
    ['phone', PHONE, 'fr', 'light'],
    ['tablet', { width: 1024, height: 768 }, 'en', 'dark'],
  ] as const) {
    const small = await s.open(`${c.at}/administration?show=rights`, {
      as: ada,
      size,
      lang,
      theme,
    });
    const row = small.getByRole('button', { name: /^Factures/ });
    await row.waitFor();
    await nothingOver(small);
    await shot(small, `rights-${name}`);
    await row.click();
    await small.getByRole('dialog').waitFor();
    await nothingOver(small);
    await shot(small, `page-${name}`);
    await small.keyboard.press('Escape');
    await small.getByRole('button', { name: /^Bea/ }).click();
    await small.getByRole('dialog').getByText('Factures').waitFor();
    await shot(small, `person-${name}`);
    await small.context().close();
  }
  await right('one', bea.id, bills, null);
  const closed = await s.open(`${c.at}/base/${bills}`, { as: bea, size: PHONE, theme: 'dark' });
  await closed.getByRole('heading', { name: /ne vous est pas ouvert/ }).waitFor();
  await nothingOver(closed);
  await shot(closed, 'closed-phone');
});
