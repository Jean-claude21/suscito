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
let app: string;
const tables: Record<string, string> = {};
const day = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toLocaleDateString('sv', { timeZone: 'Europe/Paris' });
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const write = async (op: object) => {
  const { status, body } = await ada.post(`${f.api}/changes`, { ops: [op] });
  expect(status, JSON.stringify(body)).toBe(200);
  return body.effects[0].id as string;
};
const make = (table: string, values: object) =>
  write({ kind: 'record.create', model: tables[table], values });
const change = (record: string, values: object) => write({ kind: 'record.update', record, values });
const list = async (table: string) =>
  (await ada.post(`${f.api}/records/list`, { model: tables[table] })).body.records as any[];
const learn = async () => {
  for (const m of (await ada.get(`${f.api}/models`)).body) tables[m.name] = m.id;
};
const url = (table: string, record = '') =>
  `${s.world.url}${f.at}/base/${tables[table]}${record && `/${record}`}`;
const link = (p: Page, name: string) =>
  p.locator('.reu', { has: p.getByText(name, { exact: true }) }).locator('select');

beforeAll(async () => {
  if (process.env.SHOTS) await mkdir(process.env.SHOTS, { recursive: true });
  s = await createStage();
  ada = await s.world.person('Ada', 'fr');
  f = await firm(s, ada, ['sales', 'content-team']);
  await learn();
  page = await s.open(`${f.at}/apps/new`, { as: ada });
}, 90_000);
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'left');
  await s.stop();
  expect(s.complaints).toEqual([]);
});

describe('making', () => {
  it('3. what it leans on is chosen beforehand, and one may say no', async () => {
    await page.locator('.lines1 .ln1', { hasText: 'Production' }).click();
    await page.getByRole('heading', { level: 1, name: 'À relire avant de créer' }).waitFor();
    const chosen = (name: string) => link(page, name).locator('option:checked').textContent();
    for (const name of ['Clients', 'Devis', 'Contenus'])
      await expect.poll(() => chosen(name)).toMatch(new RegExp(`^Relier .*${name}`));
    await page.getByText('Créer la commande').waitFor();
    await link(page, 'Clients').scrollIntoViewIfNeeded();
    await shot(page, 'review');
    await fits(page);
    await link(page, 'Contenus').selectOption({ label: 'Ne pas relier' });
    await page
      .getByText('Proposer un contenu qui la montre')
      .waitFor({ state: 'detached', timeout: 5000 });
    await link(page, 'Contenus').selectOption({ label: 'Relier à « Contenus »' });
    await page.getByText('Proposer un contenu qui la montre').waitFor();
    await page.getByRole('button', { name: 'Créer l’application' }).click();
    await page.waitForURL(/\/apps\/[0-9a-f-]{36}/);
    app = /apps\/([0-9a-f-]{36})/.exec(page.url())![1]!;
    await learn();
    for (const name of ['Clients', 'Devis', 'Contenus'])
      expect(Object.keys(tables).filter((k) => k.startsWith(name))).toEqual([name]);
  });

  it('7 to 11. from the quote to the delivery, with what it uses', async () => {
    const zoe = await make('Clients', { title: 'Atelier Morel' });
    const oak = await make('Clients', { title: 'Maison Chêne' });
    const stock: Record<string, string> = {};
    for (const [title, unit, min, there] of [
      ['Vinyle blanc', 'm', 20, 48],
      ['Profilé aluminium', 'm', 12, 15],
      ['Module LED', 'pièce', 60, 70],
      ['Encre noire', 'l', 2, 5],
    ] as const) {
      stock[title] = await make('Articles en stock', {
        title,
        unit,
        supplier: 'Dupont Fournitures',
      });
      await make('Mouvements', {
        title: 'Inventaire de départ',
        article: stock[title],
        way: 'Entrée',
        quantity: there,
      });
      await change(stock[title], { min });
    }
    const uses = (...all: [string, number][]) =>
      all.map(([name, quantity]) => ({ article: stock[name], quantity }));
    await make('Commandes', {
      title: 'Vitrine de Noël',
      client: oak,
      step: 'En cours',
      who: ada.id,
      start: day(-4),
      day: day(3),
      supplies: uses(['Vinyle blanc', 12], ['Encre noire', 1]),
    });
    await make('Commandes', {
      title: 'Panneaux de chantier',
      client: oak,
      step: 'Prévue',
      who: ada.id,
      start: day(1),
      day: day(12),
      supplies: uses(['Vinyle blanc', 10]),
    });
    await make('Commandes', {
      title: 'Bâche du marché',
      client: zoe,
      step: 'Prévue',
      start: day(-9),
      day: day(-2),
    });
    const quote = await make('Devis', {
      title: 'Enseigne lumineuse',
      client: zoe,
      lines: [{ what: 'Enseigne', quantity: 1, price: eur('1200.00'), rate: 20 }],
    });
    await change(quote, { step: 'Envoyé' });
    await change(quote, { step: 'Accepté' });
    const order = (await list('Commandes')).find((o) => o.values.quote === quote).id as string;

    await page.goto(url('Commandes', order));
    await page.getByRole('heading', { level: 1, name: 'Enseigne lumineuse' }).waitFor();
    await page.getByRole('button', { name: 'Corriger' }).first().click();
    const form = page.getByRole('dialog');
    await form.getByRole('button', { name: 'Ajouter une ligne' }).click();
    await form.getByLabel('Article, ligne 1').waitFor();
    await shot(page, 'order-form');
    await fits(page);
    await form.getByRole('button', { name: 'Annuler' }).click();
    await change(order, {
      start: day(5),
      day: day(18),
      who: ada.id,
      what: 'Caisson lumineux, 2,40 m sur 60 cm, posé en façade.',
      supplies: uses(['Profilé aluminium', 6], ['Module LED', 48]),
    });
    await page.goto(url('Commandes', order));
    await page.getByText('Caisson lumineux').first().waitFor();
    await shot(page, 'order');
    await fits(page);

    // 15 − 6 leaves 9 of the 12 to keep, and 70 − 48 leaves 22 of 60.
    const buys = (await list('Achats')).map((b) => [b.values.title, b.values.quantity]);
    expect(buys.sort()).toEqual([
      ['Module LED', 38],
      ['Profilé aluminium', 3],
    ]);
    await page.goto(url('Articles en stock', stock['Module LED']));
    await page.locator('.gth-f').first().waitFor();
    await shot(page, 'article');
    await fits(page);

    await page.goto(`${s.world.url}${f.at}/apps/${app}`);
    await page.getByText('Commandes en retard').waitFor();
    await page.locator('.vw-fig, .vw-tile').first().waitFor();
    await shot(page, 'home');
    await fits(page);
    for (const name of ['Commandes', 'Planning', 'Articles en stock', 'Achats', 'Mouvements']) {
      await page.locator('#second').getByRole('link', { name, exact: true }).click();
      await page.getByRole('heading', { level: 1, name }).waitFor();
      await shot(page, `page-${name.slice(0, 5)}`);
      await fits(page);
    }

    await change(order, { step: 'Livrée' });
    await page.goto(url('Commandes', order));
    await page.getByText('Proposer un contenu qui la montre').first().waitFor();
    await page.getByText(/^Une fiche serait créée dans/).waitFor();
    await shot(page, 'delivered');
    await fits(page);
    const ask = (await ada.get(`${f.api}/records/${order}/next`)).body.find((n: any) => n.request);
    expect((await ada.post(`${f.api}/requests/${ask.request}`, { do: 'accept' })).status).toBe(204);
    expect((await list('Contenus')).map((c) => [c.values.title, c.values.state])).toEqual([
      ['Enseigne lumineuse', 'Idée'],
    ]);
  }, 90_000);

  it('14. on a phone, in the dark, in English', async () => {
    const order = (await list('Commandes')).find((o) => o.values.step === 'En cours').id as string;
    const article = (await list('Articles en stock'))[0].id as string;
    for (const [name, options] of [
      ['phone', { size: PHONE }],
      ['dark', { theme: 'dark' }],
      ['tablet', { size: { width: 1024, height: 800 }, lang: 'en' as const }],
    ] as const) {
      const other = await s.open(`${f.at}/base/${tables['Commandes']}/${order}`, {
        as: ada,
        ...options,
      });
      await other.locator('.lns').first().waitFor();
      await shot(other, `order-${name}`);
      await fits(other);
      await other.goto(url('Articles en stock', article));
      await other.locator('.gth-f').first().waitFor();
      await shot(other, `article-${name}`);
      await fits(other);
      await other.goto(`${s.world.url}${f.at}/apps/${app}`);
      await other.locator('.vw-fig, .vw-tile').first().waitFor();
      await shot(other, `home-${name}`);
      await fits(other);
      await other.context().close();
    }
  });
});
