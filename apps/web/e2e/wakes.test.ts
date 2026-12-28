/* eslint-disable @typescript-eslint/no-explicit-any -- what the server answers is read as it comes */
import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let page: Page;
let phone: Page;
let nora: string;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(250);
  await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};
/** Nothing goes past the edge, at the three widths one works at. */
async function fits(p: Page) {
  for (const width of [DESK.width, 1024, PHONE.width]) {
    await p.setViewportSize({ width, height: 850 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0);
  }
  await p.setViewportSize(DESK);
}

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  c = await s.company(ada);
  await s.world.machine(ada);
  const { agents } = (await ada.get(`${c.api}/work`)).body;
  nora = agents.find((a: any) => a.definition.name === 'Nora').id;
  await ada.post(`${c.api}/changes`, {
    ops: [
      {
        kind: 'model.create',
        name: 'Contenu',
        fields: [
          { kind: 'text', key: 'title', label: 'Titre' },
          { kind: 'choice', key: 'step', label: 'Étape', options: ['Idée', 'Relecture', 'Publié'] },
        ],
      },
    ],
  });
  [page, phone] = await Promise.all([
    s.open(`${c.at}/diagram/new`, { as: ada }),
    s.open(`${c.at}/diagram/new`, { as: ada, size: PHONE, theme: 'dark' }),
  ]);
}, 90_000);
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

const fill = async (p: Page, name: string) => {
  await p.getByLabel('Que faut-il faire ?').fill(name);
  await p
    .getByRole('textbox', { name: /bien fait/ })
    .fill('DO publish_result {"en_une_phrase":"relu"}');
  await p.getByRole('group', { name: 'Qui s’en charge ?' }).getByText('Nora').click();
  await p.getByLabel('Que doit-il fournir ?').fill(`${name} fait`);
};

test('8 and 1. a step that is reached starts the work, set without a word of code', async () => {
  await fill(page, 'Relire le contenu');
  await page
    .getByLabel('Ajouter un réveil')
    .selectOption({ label: 'Une fiche est créée ou change…' });
  await page.getByLabel('Quelles fiches ?').selectOption({ label: 'Contenu' });
  await page.getByText('Créée ou modifiée', { exact: true }).click();
  await page.getByLabel('Quand ce champ change').selectOption({ label: 'Étape' });
  await page.getByRole('button', { name: 'Relecture' }).click();
  await page.getByText('Contenu : Étape devient Relecture').first().waitFor();
  await shot(page, 'record');
  await fits(page);
  await page.getByRole('button', { name: 'Ajouter au schéma' }).click();
  await page.getByRole('link', { name: /Relire le contenu/ }).waitFor();
  await page.getByText('Contenu : Étape devient Relecture').waitFor();
  await shot(page, 'diagram');

  const models = (await ada.get(`${c.api}/models`)).body;
  const model = models.find((m: any) => m.name === 'Contenu').id;
  const made = await ada.post(`${c.api}/changes`, {
    ops: [{ kind: 'record.create', model, values: { title: 'La rentrée', step: 'Idée' } }],
  });
  const record = made.body.effects[0].id;
  await ada.post(`${c.api}/changes`, {
    ops: [{ kind: 'record.update', record, values: { step: 'Relecture' } }],
  });
  await page.goto(`${s.world.url}${c.at}/cases`);
  await page.getByRole('link', { name: /La rentrée/ }).click();
  await page.getByText('Fiche modifiée').first().waitFor();
  await page.getByText('relu').waitFor();
  await shot(page, 'case');
  await page.getByRole('link', { name: 'La rentrée' }).click();
  await page.waitForURL(`**/base/${model}/${record}`);
});

test('8 and 3. an hour is set on a phone, and the work tried at once', async () => {
  await fill(phone, 'Faire le point');
  await phone
    .getByLabel('Ajouter un réveil')
    .selectOption({ label: 'À une heure, régulièrement…' });
  await phone.getByText('Semaine', { exact: true }).click();
  await phone.getByRole('button', { name: 'jeudi' }).click();
  await phone.getByLabel('À quelle heure').selectOption('8');
  await phone.getByText('Chaque lundi et jeudi à 8 h').first().waitFor();
  await shot(phone, 'time-phone');
  expect(
    await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
  await phone.getByRole('button', { name: 'Ajouter au schéma' }).click();
  await phone.waitForURL(/\/diagram\?view=how$/);
  const { attributions } = (await ada.get(`${c.api}/work`)).body;
  const { id } = attributions.find((a: any) => a.definition.name === 'Faire le point');
  await page.goto(`${s.world.url}${c.at}/diagram/${id}`);
  await page.getByRole('button', { name: 'Lancer maintenant' }).click();
  await page.waitForURL('**/cases/*');
  await page.getByText('C’est l’heure').first().waitFor();
  await page.getByText('relu').waitFor();
});

test('5. a reminder is seen in the talk, cancelled, or had at once', async () => {
  const start = async (why: string) =>
    (
      await ada.post(`${c.api}/talks`, {
        with: [{ kind: 'agent', id: nora }],
        text: `USE come_back {"in_minutes":4000,"why":"${why}"}`,
      })
    ).body.id as string;
  const talk = await start('Rappeler Paul au sujet du devis');
  await Promise.all([page, phone].map((p) => p.goto(`${s.world.url}${c.at}/talks/${talk}`)));
  for (const p of [page, phone])
    await p.getByText('Rappeler Paul au sujet du devis').last().waitFor();
  await page.getByText(/^Reprend/).waitFor();
  await shot(page, 'return');
  await shot(phone, 'return-phone');
  await fits(page);
  await page.getByRole('button', { name: 'Maintenant' }).click();
  await page.getByText('Here I am: Rappeler Paul au sujet du devis').waitFor();
  expect(await page.getByText(/^Reprend/).count()).toBe(0);

  await page.goto(`${s.world.url}${c.at}/talks/${await start('Autre chose')}`);
  await page.getByText(/^Reprend/).waitFor();
  await page.getByRole('button', { name: 'Annuler' }).click();
  await expect.poll(() => page.getByText(/^Reprend/).count()).toBe(0);
});
