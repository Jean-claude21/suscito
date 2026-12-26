import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let from: { id: string; api: string };
let to: { id: string; api: string };
let page: Page;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(250);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
const fits = async (p: Page) => {
  for (const width of [DESK.width, 1024, PHONE.width]) {
    await p.setViewportSize({ width, height: 850 });
    const over = await p.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('dialog')].map(
        (e) => e.scrollWidth - e.clientWidth,
      ),
    );
    expect(Math.max(...over)).toBeLessThanOrEqual(0);
  }
  await p.setViewportSize(DESK);
};
const blank = async (name: string) => {
  const { id } = (await ada.post('/v1/companies', { name })).body;
  return { id: id as string, api: `/v1/c/${id}` };
};
const applications = async (p: Page, company: string) => {
  await p.goto(`${s.world.url}/c/${company}/administration`);
  await p.getByRole('button', { name: 'Applications' }).click();
};

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  [from, to] = [await blank('Source'), await blank('Ailleurs')];
  page = await s.open('/', { as: ada });
}, 90_000);
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('a ready one says what it brings, then is there', async () => {
  await applications(page, from.id);
  await shot(page, 'list');
  await fits(page);
  // By the keyboard alone.
  await page.getByRole('button', { name: 'Voir Équipe contenus' }).focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Équipe contenus' });
  await dialog.getByText('Proposer des idées').waitFor();
  await shot(page, 'look');
  await fits(page);
  await dialog.getByRole('button', { name: 'Installer' }).focus();
  await page.keyboard.press('Enter');
  await dialog.waitFor({ state: 'detached' });
  await page.getByText('2 agents, 2 modèles, 1 tableau').waitFor();
  await page.goto(`${s.world.url}/c/${from.id}/boards`);
  await page.getByText('Prêts à publier').waitFor();
  await shot(page, 'board');
});

test('it is exported, installed elsewhere from its file, on a model already there', async () => {
  await applications(page, from.id);
  await page.getByRole('button', { name: 'Exporter' }).click();
  await page.getByLabel('Son nom').fill('Notre façon');
  await shot(page, 'export');
  await fits(page);
  await page.getByRole('button', { name: 'Voir ce qui part' }).click();
  await page.getByText(/Aucune fiche/).waitFor();
  await shot(page, 'leaves');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Enregistrer le fichier' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('Notre façon.json');
  const kept = join(tmpdir(), `app-${from.id}.json`);
  await download.saveAs(kept);
  const file = JSON.parse(await readFile(kept, 'utf8')) as {
    models: { name: string; fields: object[] }[];
  };

  const marks = file.models.find((m) => m.name === 'Repères')!;
  await ada.post(`${to.api}/changes`, {
    ops: [{ kind: 'model.create', name: 'Charte', fields: marks.fields }],
  });
  const phone = await s.open('/', { as: ada, size: PHONE, theme: 'dark' });
  await applications(phone, to.id);
  await shot(phone, 'list-phone');
  await phone.locator('input[type=file]').setInputFiles(kept);
  const dialog = phone.getByRole('dialog', { name: 'Notre façon' });
  await dialog
    .getByLabel('Pour « Repères »')
    .selectOption({ label: 'Utiliser « Charte », déjà là' });
  await dialog.getByText('Déjà là', { exact: true }).waitFor();
  await shot(phone, 'look-phone');
  await dialog.getByRole('button', { name: 'Installer' }).click();
  await phone.getByText('2 agents, 1 modèle, 1 tableau').waitFor();
  const models = (await ada.get(`${to.api}/models`)).body as { name: string }[];
  expect(models.map((m) => m.name).sort()).toEqual(['Charte', 'Contenus']);

  const broken = join(tmpdir(), `broken-${from.id}.json`);
  await writeFile(broken, '{"hello": 1}');
  await phone.locator('input[type=file]').setInputFiles(broken);
  await phone.getByText(/il est abîmé/).waitFor();
  await phone.getByRole('button', { name: 'Fermer' }).click();
  // The browser says that the file was refused, as it must be.
  expect(s.complaints.splice(0)).toEqual([expect.stringContaining('422')]);
});

test('it is taken away, and what holds records stays', async () => {
  const models = (await ada.get(`${from.api}/models`)).body as { id: string; name: string }[];
  await ada.post(`${from.api}/changes`, {
    ops: [
      {
        kind: 'record.create',
        model: models.find((m) => m.name === 'Contenus')!.id,
        values: { title: 'Gardé', state: 'Idée' },
      },
    ],
  });
  await applications(page, from.id);
  await page.getByRole('button', { name: 'Retirer « Équipe contenus »' }).click();
  await page.getByText(/Des fiches y sont gardées/).waitFor();
  await shot(page, 'remove');
  await fits(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Retirer', exact: true }).click();
  await page.getByText('Installées').waitFor({ state: 'detached' });
  expect((await ada.get(`${from.api}/work`)).body.agents).toEqual([]);
  expect((await ada.get(`${from.api}/models`)).body).toHaveLength(1);
});

test('in English too', async () => {
  const eve = await s.world.person('eve', 'en');
  const { id } = (await eve.post('/v1/companies', { name: 'English' })).body;
  const p = await s.open(`/c/${id}/administration`, { as: eve, lang: 'en' });
  await p.getByRole('button', { name: 'Applications' }).click();
  await p.getByRole('button', { name: 'See Meeting follow-up' }).click();
  await p.getByText(/these agents ask you/).waitFor();
  await shot(p, 'look-en');
  await fits(p);
});
