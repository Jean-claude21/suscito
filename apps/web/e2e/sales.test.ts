/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { firm, fits, shot } from './firm.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let f: Awaited<ReturnType<typeof firm>>;
let page: Page;
const day = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toLocaleDateString('sv', { timeZone: 'Europe/Paris' });
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const write = async (op: object) => {
  const { status, body } = await ada.post(`${f.api}/changes`, { ops: [op] });
  expect(status, JSON.stringify(body)).toBe(200);
  return body.effects[0].id as string;
};
const make = (table: string, values: object) =>
  write({ kind: 'record.create', model: f.model(table), values });
const change = (record: string, values: object) => write({ kind: 'record.update', record, values });
const list = async (table: string) =>
  (await ada.post(`${f.api}/records/list`, { model: f.model(table) })).body.records as any[];
const url = (table: string, record = '') =>
  `${s.world.url}${f.at}/base/${f.model(table)}${record && `/${record}`}`;
let zoe: string;
let quote: string;

beforeAll(async () => {
  if (process.env.SHOTS) await mkdir(process.env.SHOTS, { recursive: true });
  s = await createStage();
  ada = await s.world.person('Ada', 'fr');
  f = await firm(s, ada, ['sales']);
  zoe = await make('Clients', {
    title: 'Atelier Morel',
    email: 'contact@atelier-morel.example',
    phone: '+33 1 23 45 67 89',
    address: '12 rue des Lilas\n75011 Paris',
  });
  const oak = await make('Clients', { title: 'Maison Chêne', email: 'bonjour@chene.example' });
  for (const [title, price, rate] of [
    ['Enseigne lumineuse', '1200.00', 20],
    ['Pose sur façade', '340.00', 20],
    ['Affiche A2', '9.90', 5.5],
  ] as const)
    await make('Catalogue', { title, price: eur(price), rate });
  for (const [title, client, step, worth] of [
    ['Vitrine de Noël', oak, 'À qualifier', '900.00'],
    ['Panneaux de chantier', oak, 'À qualifier', '2400.00'],
    ['Signalétique du hall', zoe, 'À qualifier', '3100.00'],
  ] as const)
    await make('Affaires', { title, client, step, worth: eur(worth), closing: day(20) });
  const old = await make('Factures', {
    title: 'Cartes de visite',
    client: oak,
    due: day(-10),
    lines: [{ what: 'Cartes', quantity: 500, price: eur('0.18'), rate: 20 }],
  });
  await change(old, { step: 'Envoyée' });
  page = await s.open(`${f.at}/apps/${f.apps.sales}`, { as: ada });
}, 90_000);
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'left');
  await s.stop();
  expect(s.complaints).toEqual([]);
});

describe('sales', () => {
  it('11. a deal goes to its quote, whose parts are worked out while one writes', async () => {
    await page.getByRole('heading', { level: 1, name: 'Accueil' }).waitFor();
    await page.getByText('Reste à encaisser').waitFor();
    await page.getByText('108,00').first().waitFor();
    await shot(page, 'home');
    await fits(page);
    await page.locator('#second').getByRole('link', { name: 'Affaires', exact: true }).click();
    const move = page.getByRole('combobox', { name: /Signalétique du hall/ });
    await move.selectOption({ label: 'Proposition' });
    await expect.poll(async () => (await list('Devis')).length).toBe(1);
    quote = (await list('Devis'))[0].id;

    await page.goto(url('Devis', quote));
    await page.getByRole('heading', { level: 1, name: 'Signalétique du hall' }).waitFor();
    await page.getByRole('button', { name: 'Corriger' }).first().click();
    const form = page.getByRole('dialog');
    await form.getByRole('button', { name: 'Ajouter une ligne' }).first().click();
    await form.getByRole('textbox', { name: 'Désignation, ligne 1' }).waitFor();
    await shot(page, 'quote-line');
    await form.getByRole('button', { name: 'Annuler' }).click();
    // The rest of the lines is written at once; what follows from them is what matters here.
    await change(quote, {
      lines: [
        { what: 'Enseigne lumineuse', quantity: 1, price: eur('1200.00'), rate: 20 },
        { what: 'Pose sur façade', quantity: 2, price: eur('340.00'), rate: 20 },
        { what: 'Affiche A2', quantity: 40, price: eur('9.90'), rate: 5.5 },
      ],
      parts: [{ label: 'Acompte', percent: 30 }],
    });
    await page.goto(url('Devis', quote));
    await page.getByRole('button', { name: 'Corriger' }).first().click();
    const parts = form.locator('.lns').last();
    await form.getByRole('button', { name: 'Ajouter une ligne' }).nth(1).click();
    await parts.getByRole('textbox', { name: 'Part, ligne 2' }).fill('Solde');
    await parts.getByRole('spinbutton', { name: 'Pour cent, ligne 2' }).fill('70');
    await parts.getByText('1 871,65').first().waitFor();
    await shot(page, 'quote-form');
    await fits(page);
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await form.waitFor({ state: 'detached' });
    await page.getByText('100').first().waitFor();
    await shot(page, 'quote');
    await fits(page);
  });

  it('11 and 9. accepted, its invoices are there; the client says what is owed, and from where', async () => {
    await change(quote, { step: 'Envoyé' });
    await change(quote, { step: 'Accepté' });
    const made = (await list('Factures')).filter((i) => i.values.quote === quote);
    expect(made).toHaveLength(2);
    const deposit = made.find((i) => i.values.part === 'Acompte').id as string;
    await page.goto(url('Factures', deposit));
    await page.getByText('À envoyer').first().waitFor();
    expect(await page.getByText('FAC-').count()).toBe(0);
    await change(deposit, { step: 'Envoyée' });
    await make('Paiements', { title: 'Virement', invoice: deposit, amount: eur('300.00') });
    await page.getByText('FAC-').first().waitFor();
    await page.reload();
    const from = page.locator('.gth-f');
    await from.getByRole('link', { name: 'Paiements' }).waitFor();
    await shot(page, 'invoice');
    await fits(page);
    await page.goto(url('Clients', zoe));
    await page.getByText('Réuni depuis').waitFor();
    await shot(page, 'client');
    await page.getByRole('link', { name: 'Factures' }).last().waitFor();

    for (const [name, options] of [
      ['phone', { size: PHONE }],
      ['dark', { theme: 'dark' }],
      ['tablet', { size: { width: 1024, height: 800 }, lang: 'en' as const }],
    ] as const) {
      const other = await s.open(`${f.at}/base/${f.model('Factures')}/${deposit}`, {
        as: ada,
        ...options,
      });
      await other.locator('.gth-f').first().waitFor();
      await shot(other, `invoice-${name}`);
      await fits(other);
      await other.goto(url('Devis', quote));
      await other.locator('.lns').nth(1).waitFor();
      await shot(other, `quote-${name}`);
      await fits(other);
      await other.goto(`${s.world.url}${f.at}/apps/${f.apps.sales}`);
      await other.locator('.vw-fig, .vw-tile').first().waitFor();
      await shot(other, `home-${name}`);
      await fits(other);
      await other.context().close();
    }
  });

  it('9. gathering, a share and what replaces it are set without a word of code', async () => {
    await page.goto(`${s.world.url}${f.at}/base/${f.model('Clients')}`);
    await page.getByRole('heading', { level: 1, name: 'Clients' }).waitFor();
    await page.getByRole('button', { name: /^Autres gestes sur/ }).click();
    await page.getByRole('menuitem', { name: 'Champs' }).click();
    const form = page.getByRole('dialog');
    await form.getByRole('button', { name: 'Ajouter un champ' }).last().click();
    const field = form.locator('.fe').last();
    await field.getByLabel('Nom du champ').fill('Affaires gagnées');
    await field.getByLabel('Genre').selectOption({ label: 'Nombre' });
    await field.locator('.more > summary').click();
    await field
      .getByRole('combobox', { name: 'Calcul', exact: true })
      .selectOption({ label: 'Réunir d’autres fiches' });
    await field
      .getByLabel('Des fiches qui mènent ici')
      .selectOption({ label: 'Affaires · Client' });
    await field.getByRole('button', { name: 'Ajouter une condition' }).first().click();
    await field.getByLabel('Champ', { exact: true }).selectOption({ label: 'Étape' });
    await field.getByRole('button', { name: 'Gagnée', exact: true }).click();
    await field.scrollIntoViewIfNeeded();
    await shot(page, 'gather-set');
    await fits(page);
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await form.waitFor({ state: 'detached' });
    await page.goto(url('Clients', zoe));
    const row = page.locator('.rec > div', { hasText: 'Affaires gagnées' });
    await row.getByRole('link', { name: 'Affaires' }).waitFor();
    expect(await row.locator('dd').textContent()).toMatch(/^1\D/);

    await page.goto(url('Factures'));
    await page.getByRole('button', { name: /^Autres gestes sur/ }).click();
    await page.getByRole('menuitem', { name: 'Champs' }).click();
    const net = form.getByRole('group', { name: 'Total hors taxe' });
    await net.locator('.more > summary').click();
    expect(await net.getByLabel('Sauf si ce champ est rempli').inputValue()).toBe('own_net');
    await shot(page, 'instead-set');
    // What was read is what is kept.
    const before = (await ada.get(`${f.api}/models`)).body.find((m: any) => m.name === 'Factures');
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await form.waitFor({ state: 'detached' });
    const after = (await ada.get(`${f.api}/models`)).body.find((m: any) => m.name === 'Factures');
    expect(after.fields).toEqual(before.fields);

    await page.goto(url('Devis'));
    await page.getByRole('button', { name: /^Autres gestes sur/ }).click();
    await page.getByRole('menuitem', { name: 'Champs' }).click();
    const share = form
      .getByRole('group', { name: 'À payer en plusieurs fois' })
      .getByRole('group', { name: 'Hors taxe' });
    await share.locator('.more > summary').click();
    expect(await share.getByLabel('Du montant').inputValue()).toBe('net');
    await share.scrollIntoViewIfNeeded();
    await shot(page, 'share-set');
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await form.waitFor({ state: 'detached' });
    const kept = (await ada.get(`${f.api}/models`)).body.find((m: any) => m.name === 'Devis');
    const parts = kept.fields.find((x: any) => x.key === 'parts');
    expect(parts.columns[2].calc).toEqual({ share: 'net', by: 'percent' });
  });

  it('an invoice that left is cancelled by a credit note; its document says what came before', async () => {
    const mine = (await list('Factures')).filter((i) => i.values.quote === quote);
    const balance = mine.find((i) => i.values.part === 'Solde').id as string;
    await change(balance, { step: 'Envoyée' });
    await page.goto(`${url('Factures', balance)}/paper`);
    await page.getByRole('link', { name: 'Télécharger' }).waitFor();
    await page.waitForTimeout(500);
    await shot(page, 'paper-balance');
    await change(balance, { step: 'Annulée' });
    await expect.poll(async () => (await list('Avoirs')).length).toBe(1);
    const [note] = await list('Avoirs');
    await change(note.id, { step: 'Envoyé' });
    await page.goto(url('Avoirs', note.id));
    await page.getByText('AVO-').first().waitFor();
    await page.getByRole('link', { name: /^FAC-\d+-\d+ · / }).waitFor();
    await shot(page, 'credit');
    await fits(page);
    await page.goto(`${url('Avoirs', note.id)}/paper`);
    await page.getByRole('link', { name: 'Télécharger' }).waitFor();
    await page.waitForTimeout(500);
    await shot(page, 'paper-credit');
    await page.goto(url('Factures', balance));
    // Cancelled, it keeps the number it left with.
    await page.getByText('FAC-').first().waitFor();
    await page.getByText('Annulée').first().waitFor();
  });

  it('lines made of other lines, and what a document recalls, are set without a word of code', async () => {
    await page.goto(url('Devis'));
    await page.getByRole('button', { name: /^Autres gestes sur/ }).click();
    await page.getByRole('menuitem', { name: 'Champs' }).click();
    const form = page.getByRole('dialog');
    const kept = form.getByRole('group', { name: 'Détail de la taxe', exact: true });
    expect(await kept.getByLabel(/^Une ligne par/).inputValue()).toBe('rate');
    await form.getByRole('button', { name: 'Ajouter un champ' }).last().click();
    const field = form.locator('.fe').last();
    await field.getByLabel('Nom du champ').fill('Par taux');
    await field.getByLabel('Genre').selectOption({ label: 'Lignes' });
    await field.getByRole('combobox', { name: /^D’où viennent/ }).selectOption({ label: 'Lignes' });
    await field.getByRole('combobox', { name: /^Une ligne par/ }).selectOption({ label: 'Taxe' });
    await field.getByLabel('Additionner « Montant de taxe »').uncheck();
    await field
      .getByRole('combobox', { name: /^Pour arriver à/ })
      .selectOption({ label: 'Total hors taxe' });
    await field.getByLabel('Nom de la colonne « Montant »').fill('Base');
    await field.scrollIntoViewIfNeeded();
    await shot(page, 'group-set');
    await fits(page);
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await form.waitFor({ state: 'detached' });
    const model = (await ada.get(`${f.api}/models`)).body.find((m: any) => m.name === 'Devis');
    const [made] = model.fields.filter((x: any) => x.label === 'Par taux');
    expect(made.calc.group).toBe('lines');
    expect(made.calc.take).toEqual([
      { as: 'taxe', from: 'rate' },
      { as: 'base', from: 'amount', whole: 'net' },
    ]);

    await page.goto(
      `${s.world.url}${f.at}/setup/${f.apps.sales}/documents?table=${f.model('Factures')}`,
    );
    await page.getByLabel('Rappeler les documents d’avant').waitFor();
    await page.getByLabel('Titre de ce rappel').fill('Factures précédentes');
    await page.getByLabel('Titre de ce rappel').blur();
    const papers = async () => (await ada.get(`${f.api}/papers`)).body.papers;
    await expect
      .poll(async () => (await papers())[f.model('Factures')].earlier.label)
      .toBe('Factures précédentes');
    await page.getByLabel('Rappeler les documents d’avant').scrollIntoViewIfNeeded();
    await shot(page, 'earlier-set');
    await fits(page);
  });
});
