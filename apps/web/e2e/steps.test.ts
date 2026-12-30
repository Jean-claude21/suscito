/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { firm, fits, shot } from './firm.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

const day = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toLocaleDateString('sv', { timeZone: 'Europe/Paris' });
let s: Stage;
let ada: Person;
let f: Awaited<ReturnType<typeof firm>>;
let page: Page;
let app: string;
let deals: string;
let visits: string;
const url = (to: string) => `${s.world.url}${f.at}${to}`;
const write = async (model: string, values: object) => {
  const { status, body } = await ada.post(`${f.api}/changes`, {
    ops: [{ kind: 'record.create', model, values }],
  });
  expect(status, JSON.stringify(body)).toBe(200);
  return body.effects[0].id as string;
};
const made = async (model: string) =>
  (await ada.post(`${f.api}/records/list`, { model })).body.records as any[];

beforeAll(async () => {
  if (process.env.SHOTS) await mkdir(process.env.SHOTS, { recursive: true });
  s = await createStage();
  ada = await s.world.person('Ada', 'fr');
  f = await firm(s, ada, []);
  const table = async (name: string, fields: object[]) => {
    const { status, body } = await ada.post(`${f.api}/changes`, {
      ops: [{ kind: 'model.create', name, fields }],
    });
    expect(status, JSON.stringify(body)).toBe(200);
    return (await ada.get(`${f.api}/models`)).body.find((m: any) => m.name === name).id as string;
  };
  const lines = {
    kind: 'lines',
    key: 'lines',
    label: 'Détail',
    columns: [
      { kind: 'text', key: 'what', label: 'Quoi' },
      { kind: 'number', key: 'count', label: 'Nombre' },
    ],
  };
  const title = { kind: 'text', key: 'title', label: 'Titre', required: true };
  deals = await table('Affaires', [
    title,
    { kind: 'choice', key: 'step', label: 'Étape', options: ['Ouverte', 'Accordée', 'Perdue'] },
    { kind: 'date', key: 'by', label: 'Date promise' },
    lines,
  ]);
  visits = await table('Visites', [
    title,
    { kind: 'link', key: 'deal', label: 'Affaire', model: deals },
    { kind: 'date', key: 'day', label: 'Jour' },
    { kind: 'choice', key: 'state', label: 'État', options: ['À faire', 'Faite'] },
    lines,
  ]);
  const models = [deals, visits];
  const { file } = (await ada.post(`${f.api}/apps/pack`, { name: 'Suivi', models })).body;
  const reused = Object.fromEntries(
    file.models.map((m: any) => [m.id, m.name === 'Affaires' ? deals : visits]),
  );
  const { status, body } = await ada.post(`${f.api}/apps`, { file, reused, open: true });
  expect(status, JSON.stringify(body)).toBe(201);
  app = body.id;
  page = await s.open(`${f.at}/setup/${app}/steps`, { as: ada });
}, 90_000);
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'left');
  await s.stop();
  expect(s.complaints).toEqual([]);
});

const pick = (p: Page, label: string, option: string) =>
  p.getByLabel(label).selectOption({ label: option });

describe('steps that nobody holds', () => {
  it('1 and 12. one is written from the setup of an application, without a word of code', async () => {
    await page.getByText('Aucune suite pour le moment.').waitFor();
    await shot(page, 'none');
    await page.getByRole('link', { name: 'Ajouter une suite' }).click();
    await page.getByLabel('Que faut-il faire ?').fill('Préparer la visite');
    await page.getByText('Créée ou modifiée', { exact: true }).click();
    await pick(page, 'Quand ce champ change', 'Étape');
    await page.getByRole('button', { name: 'Accordée' }).click();
    await page.getByRole('group', { name: 'Qui s’en charge ?' }).getByText('Automatique').click();
    // The table nearest to it, the same fields and the link back are there already.
    await expect.poll(() => page.getByLabel('Dans quelle table ?').inputValue()).toBe(visits);
    for (const [name, value] of [
      ['Titre', 'read title'],
      ['Affaire', 'self'],
      ['Détail', 'read lines'],
    ] as const)
      expect(await page.getByLabel(name, { exact: true }).inputValue()).toBe(value);
    await pick(page, 'Remplir un autre champ…', 'Jour');
    await page.getByLabel('jours après').fill('3');
    await pick(page, 'Remplir un autre champ…', 'État');
    await pick(page, 'Valeur : État', 'À faire');
    await page.getByLabel('Comment dire que c’est fait ?').fill('Visite préparée');
    await shot(page, 'step');
    await fits(page);
    await page.getByRole('button', { name: 'Ajouter au schéma' }).click();
    await page.waitForURL(/\/diagram\?view=how$/);
  });

  it('6 and 13. another waits for a date and asks before', async () => {
    await page.goto(url(`/diagram/new?model=${visits}`));
    await page.getByLabel('Que faut-il faire ?').fill('Clore la visite');
    await page.getByRole('group', { name: 'Qui s’en charge ?' }).getByText('Automatique').click();
    await page.getByText('Changer une fiche', { exact: true }).click();
    await pick(page, 'Remplir un autre champ…', 'État');
    await pick(page, 'Valeur : État', 'Faite');
    await page.getByText('Lui demander avant').click();
    await page.getByLabel('Comment dire que c’est fait ?').fill('Visite close');
    await page
      .getByRole('group', { name: 'Attendre avant de commencer' })
      .or(page.getByRole('radiogroup', { name: 'Attendre avant de commencer' }))
      .getByText('Selon une date')
      .click();
    await page.getByRole('spinbutton', { name: 'Combien' }).fill('2');
    await pick(page, 'Quelle date', 'Jour');
    await page
      .getByText(/2 jours après/)
      .first()
      .waitFor();
    await shot(page, 'waits');
    await fits(page);
    await page.getByRole('button', { name: 'Ajouter au schéma' }).click();
    await page.waitForURL(/\/diagram\?view=how$/);
    await page.getByText('Clore la visite').first().waitFor();
    await shot(page, 'drawing');
    await fits(page);
    await page.goto(url(`/setup/${app}/steps`));
    await page.getByRole('link', { name: /Clore la visite/ }).waitFor();
    expect(await page.locator('.stps li').count()).toBe(2);
    await shot(page, 'steps');
    await fits(page);
  });

  it('1, 4, 6 and 13. a record starts them; it says what comes next, and one answers there', async () => {
    const deal = await write(deals, {
      title: 'Salle des fêtes',
      step: 'Ouverte',
      lines: [{ what: 'Chaises', count: 40 }],
    });
    await page.goto(url(`/base/${deals}/${deal}`));
    await page.getByRole('heading', { name: 'Salle des fêtes' }).first().waitFor();
    expect(await page.getByText('Et maintenant').count()).toBe(0);
    const { status } = await ada.post(`${f.api}/changes`, {
      ops: [{ kind: 'record.update', record: deal, values: { step: 'Accordée' } }],
    });
    expect(status).toBe(200);
    const [visit] = await made(visits);
    expect(visit).toMatchObject({ title: 'Salle des fêtes' });
    expect(visit.values).toMatchObject({
      deal,
      day: day(3),
      state: 'À faire',
      lines: [{ what: 'Chaises', count: 40 }],
    });
    await page.goto(url(`/base/${visits}/${visit.id}`));
    await page.getByText('Et maintenant').waitFor();
    await page.getByText(/^Prévu/).waitFor();
    await shot(page, 'next');
    await fits(page);
    await page.getByRole('button', { name: 'Maintenant' }).click();
    const yes = page.getByRole('button', { name: 'Le faire', exact: true });
    await yes.waitFor();
    await shot(page, 'asked');
    await fits(page);
    await yes.click();
    await expect.poll(async () => (await made(visits))[0].values.state).toBe('Faite');
    await expect.poll(() => page.getByText('Et maintenant').count()).toBe(0);
    await shot(page, 'after');
  });

  it('7. what cannot be written blocks nothing: whoever answers for it reads why', async () => {
    const models = (await ada.get(`${f.api}/models`)).body;
    const fields = models.find((m: any) => m.id === visits).fields;
    const change = (all: object[]) =>
      ada.post(`${f.api}/changes`, {
        ops: [{ kind: 'model.update', model: visits, fields: all }],
      });
    await change([...fields, { kind: 'text', key: 'code', label: 'Code', required: true }]);
    const deal = await write(deals, { title: 'Marché couvert', step: 'Accordée' });
    await page.goto(url(`/base/${deals}/${deal}`));
    await page.getByText('Cette étape n’a pas pu écrire dans la base.').waitFor();
    await shot(page, 'trouble');
    await fits(page);
    await change(fields);
    await page.getByRole('button', { name: 'Réessayer' }).click();
    await expect.poll(async () => (await made(visits)).length).toBe(2);
  });

  it('15. in English, in the dark, on a phone, and with the keys alone', async () => {
    const phone = await s.open(`${f.at}/setup/${app}/steps`, {
      as: ada,
      size: PHONE,
      theme: 'dark',
      lang: 'en',
    });
    await phone.locator('.stps li').first().waitFor();
    await shot(phone, 'steps-phone');
    await phone.locator('.stps a').first().click();
    await phone.getByRole('heading', { name: /What is written/ }).waitFor();
    await shot(phone, 'step-phone');
    const visit = (await made(visits)).find((v) => v.title === 'Marché couvert');
    await phone.goto(url(`/base/${visits}/${visit.id}`));
    await phone.getByText('What happens now').waitFor();
    await shot(phone, 'next-phone');
    const dark = await s.open(`${f.at}/diagram?view=how`, { as: ada, theme: 'dark', lang: 'en' });
    await dark.locator('.bx.itself').first().waitFor();
    await shot(dark, 'drawing-dark');
    await dark.locator('.bx.itself').first().focus();
    await dark.keyboard.press('Enter');
    await dark.getByRole('heading', { name: 'What is done' }).waitFor();
    await shot(dark, 'step-dark');
    for (const p of [phone, dark])
      expect(await p.locator('body').innerText()).not.toMatch(/\{\w+\}/);
  });
});
