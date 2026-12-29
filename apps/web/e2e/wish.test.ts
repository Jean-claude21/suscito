/* eslint-disable @typescript-eslint/no-explicit-any -- what the server answers is read as it comes */
import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createService, type Service } from '../../server/test/service.ts';
import { until } from '../../server/test/world.ts';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let nora: string;
let people: string;
let page: Page;
let notes: Service;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
const fits = async (p: Page) =>
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
const TEXT =
  'Bonjour Léa,\n\nVotre table est prête. Elle vous attend à l’atelier depuis lundi.\n\nÀ bientôt';
const asks = async () => (await ada.get(`${c.api}/requests`)).body as any[];
/** Nora is asked to use a tool, in a new conversation. */
const talk = async (tool: string, input: object) => {
  const { body } = await ada.post(`${c.api}/talks`, {
    with: [{ kind: 'agent', id: nora }],
    text: `USE ${tool} ${JSON.stringify(input)}`,
  });
  await page.goto(`${s.world.url}${c.at}/talks/${body.id}`);
  return body.id as string;
};
const card = (name: string | RegExp, p = page) => p.getByRole('article', { name }).last();
const version = (n: number, p = page) =>
  p.getByRole('region', { name: `Version ${n}`, exact: true });
const button = (name: string, p = page) => p.getByRole('button', { name, exact: true });
const mail = (to: string) => ({ to, subject: 'Votre table', text: TEXT });
const sent = (to: string) => s.world.sent.filter((m) => m.to === to).map((m) => m.text);

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  [s, notes] = await Promise.all([createStage(), createService('open')]);
  ada = await s.world.person('ada', 'fr');
  c = await s.company(ada);
  await s.world.machine(ada);
  const { agents } = (await ada.get(`${c.api}/work`)).body;
  const { definition, id } = agents.find((a: any) => a.definition.name === 'Nora');
  nora = id;
  await ada.post(`${c.api}/agents`, {
    id,
    definition: { ...definition, access: { level: 'propose' } },
  });
  people = (await ada.get(`${c.api}/models`)).body[0].id;
  page = await s.open(`${c.at}/today`, { as: ada });
}, 90_000);
afterAll(async () => {
  if (shots) await s?.see(shots, 'wish-left');
  notes?.stop();
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('1 to 5. three answers; each version says what moved; one may write it oneself', async () => {
  await talk('act_send_message', mail('lea@example.com'));
  const it = card(/lea@example.com/);
  await button('Ne pas envoyer').waitFor();
  expect(await it.getByRole('button').allInnerTexts()).toEqual([
    'Envoyer',
    'Changer ceci',
    'Garder en brouillon',
    'Ne pas envoyer',
  ]);
  // As it will leave: with its lines.
  expect(await it.locator('.asis').innerText()).toBe(TEXT);
  await shot(page, 'wish-three');

  // Nothing but the keyboard: asked, left, and back where one was.
  await button('Changer ceci').focus();
  await page.keyboard.press('Enter');
  const box = it.getByLabel('Que doit changer Nora ?');
  await expect.poll(() => box.evaluate((e) => e === document.activeElement)).toBe(true);
  await it.getByText('Elle vous attend à l’atelier depuis lundi.').waitFor();
  await shot(page, 'wish-box');
  await page.keyboard.press('Escape');
  await box.waitFor({ state: 'detached' });
  await expect
    .poll(() => button('Changer ceci').evaluate((e) => e === document.activeElement))
    .toBe(true);
  await page.keyboard.press('Enter');
  expect(await button('Demander').isDisabled()).toBe(true);
  await page.keyboard.type('Dites que nous fermons à 18 h.');
  await page.keyboard.press('Enter');

  await version(2).waitFor();
  expect(sent('lea@example.com')).toEqual([]);
  await version(2).getByText('Demandé : « Dites que nous fermons à 18 h. »').waitFor();
  // The sentence that came, and nothing of what stayed.
  expect(await version(2).getByRole('insertion').allInnerTexts()).toEqual([
    'Dites que nous fermons à 18 h.',
  ]);
  expect(await version(2).getByRole('deletion').count()).toBe(0);
  await shot(page, 'wish-second');

  // A wish ready to be asked: one gesture, and the third is compared with the second.
  await button('Changer ceci').click();
  await button('Plus court').click();
  await version(3).waitFor();
  expect(await version(3).getByRole('insertion').allInnerTexts()).toEqual(['Plus court']);

  // The first says what was asked of it, and leads to the second.
  const first = page.getByRole('article', { name: /lea@example.com/ }).first();
  await first.getByRole('button').first().click();
  await first.getByText('Version 1').waitFor();
  await first.getByText('Changement demandé :').waitFor();
  await first.getByText('Dites que nous fermons à 18 h.').waitFor();
  await first.getByRole('link', { name: 'Voir la version 2' }).waitFor();
  await shot(page, 'wish-trace');

  // By one's own hand, and it leaves exactly so.
  await button('Changer ceci').click();
  await button('Corriger moi-même').click();
  await button('Annuler').click();
  await button('Changer ceci').click();
  await button('Corriger moi-même').click();
  const own = card(/lea@example.com/).getByLabel('Texte');
  await own.fill('Chère Léa,\n\nVotre table est prête.');
  await shot(page, 'wish-own');
  await button('Envoyer ainsi').click();
  await expect
    .poll(() => sent('lea@example.com'))
    .toEqual(['Chère Léa,\n\nVotre table est prête.']);
});

test('6 and 9. a plain no ends it; a version that did not move says so', async () => {
  const id = await talk('act_send_message', mail('max@example.com'));
  await button('Changer ceci').click();
  await page.keyboard.type('SAME');
  await page.keyboard.press('Enter');
  await version(2).getByText('Rien n’a changé depuis la version précédente.').waitFor();
  await button('Ne pas envoyer').click();
  await until(async () => !(await asks()).length);
  const { body } = await ada.get(`${c.api}/cases/${id}`);
  await until(async () => body.runs.every((r: any) => r.state !== 'ready'));
  expect(body.runs).toHaveLength(2);
  expect(sent('max@example.com')).toEqual([]);
});

test('7. a change of the base, and a result one reads again', async () => {
  await talk('save_record', { model: people, values: { title: 'Zoé Martin' } });
  await card(/changement dans la base/).waitFor();
  await button('Changer ceci').click();
  expect(await button('Corriger moi-même').count()).toBe(0);
  expect(await button('Plus court').count()).toBe(0);
  await page.keyboard.type('SARL');
  await page.keyboard.press('Enter');
  await version(2).getByRole('deletion').getByText('Zoé Martin', { exact: true }).waitFor();
  await version(2).getByText('Zoé Martin SARL', { exact: true }).waitFor();
  await shot(page, 'wish-change');
  await button('Accepter').click();
  await until(async () => {
    const { body } = await ada.post(`${c.api}/records/list`, { model: people });
    return body.records.some((r: any) => r.title === 'Zoé Martin SARL');
  });

  await ada.post(`${c.api}/attributions`, {
    definition: {
      name: 'Résumer',
      purpose: 'Résumer.\nDO publish_result {"said":"Bon mois."}',
      holder: { kind: 'agent', id: nora },
      wake: { start: { on: 'record', model: people, change: 'created' } },
      result: {
        fact: 'said',
        review: true,
        fields: [{ kind: 'text', key: 'said', label: 'Résumé' }],
      },
    },
  });
  await ada.post(`${c.api}/changes`, {
    ops: [{ kind: 'record.create', model: people, values: { title: 'Paul' } }],
  });
  await until(async () => (await asks()).some((a) => a.kind === 'result'));
  await page.goto(`${s.world.url}${c.at}/today`);
  const it = card(/Résumer/);
  await it.getByRole('button', { name: 'Changer ceci' }).click();
  await it.getByLabel('Que doit changer Nora ?').fill('Et la suite.');
  await it.getByRole('button', { name: 'Demander' }).click();
  await version(2).getByText('Bon mois. Et la suite.', { exact: true }).waitFor();
  await shot(page, 'wish-result');
  await it.getByRole('button', { name: 'Accepter' }).click();
  await until(async () => !(await asks()).length);
});

test('8. a service too, that no hand rewrites', async () => {
  const { body } = await ada.post(`${c.api}/tools`, { url: notes.url, name: 'Carnet' });
  const input = { text: 'Rappeler l’imprimeur lundi, pour les affiches de la rentrée.' };
  await talk('use_tool', { connection: body.connection, tool: 'add_note', input });
  await card(/Carnet/).waitFor();
  await button('Changer ceci').click();
  expect(await button('Corriger moi-même').count()).toBe(0);
  await page.keyboard.type('Avant midi.');
  await page.keyboard.press('Enter');
  await version(2).getByRole('insertion').waitFor();
  expect(await version(2).getByRole('insertion').allInnerTexts()).toEqual(['Avant midi.']);
  await shot(page, 'wish-service');
  expect(notes.wrote).toEqual([]);
  await button('Accepter').click();
  await until(async () => notes.wrote.length === 1);
});

test('11. in English, dark, on a tablet and a phone', async () => {
  const id = await talk('act_send_message', mail('eve@example.com'));
  await button('Changer ceci').waitFor();
  const [phone, tablet] = await Promise.all([
    s.open(`${c.at}/talks/${id}`, { as: ada, lang: 'en', size: PHONE, theme: 'dark' }),
    s.open(`${c.at}/talks/${id}`, { as: ada, theme: 'dark', size: { ...DESK, width: 1024 } }),
  ]);
  await button('Change this', phone).tap();
  await phone.getByLabel('What should Nora change?').waitFor();
  await fits(phone);
  await shot(phone, 'wish-phone-box');
  await button('Kinder', phone).tap();
  await version(2, phone).getByText('What changed').waitFor();
  await version(2, tablet).getByText('Ce qui a changé').waitFor();
  await fits(phone);
  await fits(tablet);
  await version(2, phone).scrollIntoViewIfNeeded();
  await shot(phone, 'wish-phone');
  await shot(tablet, 'wish-tablet');
});
