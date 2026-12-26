import { randomUUID } from 'node:crypto';
import { canBeUnique as kept, type Field } from '@kete/base';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { canBeUnique } from '../src/features/base/unique.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

const shots = process.env.SHOTS;
let s: Stage;
let anne: Person;
let api: string;
let at: string;
let page: Page;
const model = randomUUID();
const shot = (name: string) => shots && page.screenshot({ path: `${shots}/${name}.png` });

beforeAll(async () => {
  s = await createStage();
  anne = await s.world.person('anne', 'fr');
  ({ at, api } = await s.company(anne, 'Atelier'));
  const orders: [string, object][] = [
    ['Commande Aubry', { ref: 'C-12', start: '2026-03-02', end: '2026-03-20' }],
    ['Commande Diallo', { ref: 'c-12', start: '2026-03-09', end: '2026-03-01' }],
    ['Commande Roux', { ref: 'C-14', start: '2026-04-01' }],
  ];
  const { status } = await anne.post(`${api}/changes`, {
    ops: [
      {
        kind: 'model.create',
        id: model,
        name: 'Commandes',
        fields: [
          { kind: 'text', key: 'title', label: 'Nom' },
          { kind: 'text', key: 'ref', label: 'Référence' },
          { kind: 'date', key: 'start', label: 'Début' },
          { kind: 'date', key: 'end', label: 'Fin' },
        ],
      },
      ...orders.map(([title, values]) => ({
        kind: 'record.create',
        model,
        values: { title, ...values },
      })),
    ],
  });
  expect(status).toBe(200);
  page = await s.open(`${at}/base/${model}`, { as: anne });
}, 60_000);
afterAll(async () => {
  if (shots) await s.see(shots, 'rules');
  const complaints = s.complaints;
  await s.stop();
  // What is refused is refused by the server: the browser notes it.
  expect(complaints.filter((c) => !/40[09]|422/.test(c))).toEqual([]);
});

test('a rule and a unique field are tried on the real records as they are written', async () => {
  await page.setViewportSize({ width: 1280, height: 1500 });
  await page.getByRole('button', { name: 'Champs et règles' }).click();
  const form = page.getByRole('dialog');
  const field = (name: string) => form.getByRole('group', { name, exact: true });
  await field('Référence')
    .getByLabel(/unique/)
    .check();
  await field('Référence')
    .getByText(/2 fiches en double.*Aubry, Commande Diallo/)
    .waitFor();

  await form.getByRole('button', { name: 'Ajouter une règle' }).click();
  await form.getByLabel('La règle, comme vous la diriez').fill('La fin vient après le début.');
  const rule = form.getByRole('group', { name: 'La fin vient après le début.' });
  const hold = rule.getByRole('group', { name: 'Ce qu’il faut' });
  await hold.getByRole('combobox', { name: 'Champ' }).selectOption({ label: 'Fin' });
  await hold.getByRole('combobox', { name: 'Comparaison' }).selectOption({ label: 'après' });
  await hold.getByRole('combobox', { name: 'Comparé à' }).selectOption({ label: 'Début' });
  await rule.getByText(/1 fiche ne la respecte pas.*Diallo/).waitFor();
  await rule.getByRole('button', { name: 'Seulement dans certains cas' }).click();
  await shot('form');
  await rule.getByRole('button', { name: /Retirer la condition sur Référence/ }).click();

  // The doubles are said, and nothing is kept while they are there.
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await form.getByText(/Référence.*est unique.*prise/).waitFor();
  const list = await anne.post(`${api}/records/list`, { model });
  const diallo = list.body.records.find((r: { title: string }) => r.title.includes('Diallo'));
  await anne.post(`${api}/changes`, {
    ops: [{ kind: 'record.update', record: diallo.id, values: { ref: 'C-13' } }],
  });
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await form.waitFor({ state: 'detached' });
});

test('it holds in the form of a record, in the words of who wrote it', async () => {
  await page.getByRole('button', { name: 'Fiche', exact: true }).first().click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Nom').fill('Commande Petit');
  await form.getByLabel('Référence').fill('C-14 ');
  await form.getByLabel('Début').fill('2026-05-10');
  await form.getByLabel('Fin').fill('2026-05-01');
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await form.getByText(/déjà prise.*Commande Roux/).waitFor();
  await form.getByLabel('Référence').fill('C-15');
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await form.getByText('La fin vient après le début.').waitFor();
  await shot('refused');
  await form.getByLabel('Fin').fill('2026-05-30');
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await form.waitFor({ state: 'detached' });
});

test('a rule is taken away with its field, and reads on a phone', async () => {
  await page.goto(`${s.world.url}${at}/base/${model}`);
  await page.setViewportSize({ width: PHONE.width, height: 1500 });
  await page.getByRole('button', { name: 'Champs et règles' }).click();
  const form = page.getByRole('dialog');
  const hold = form.getByRole('group', { name: 'Ce qu’il faut' });
  expect(await hold.getByRole('combobox', { name: 'Comparé à' }).inputValue()).toBe('start');
  await shot('phone');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
  await form.getByRole('button', { name: 'Retirer le champ Début' }).click();
  expect(await hold.getByRole('combobox').count()).toBe(0);
  await form.getByRole('button', { name: 'Annuler' }).click();
});

test('offers to be unique what the base accepts', () => {
  for (const kind of [
    'text',
    'number',
    'money',
    'date',
    'checkbox',
    'choice',
    'link',
    'who',
    'file',
  ])
    for (const more of [{}, { multiple: true }, { long: true }]) {
      const field = { kind, ...more } as unknown as Field;
      expect(canBeUnique(field), JSON.stringify(field)).toBe(kept(field));
    }
});
