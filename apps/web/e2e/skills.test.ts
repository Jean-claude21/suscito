import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, type Person, PHONE, type Stage, written } from './stage.ts';

let s: Stage;
let ada: Person;
let bob: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let nora: string;
let basile: string;
let page: Page;
let folder: string;
let link: string;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
const METHOD = `---
name: preparer-un-salon
description: Quand un salon approche, pour décider quoi montrer.
---

# Préparer un salon

1. Lire la **taille du stand** dans \`documents/stand.md\`
2. Choisir trois meubles, pas plus
3. Rappeler chaque visiteur sous trois jours`;
const elsewhere = createServer((asked, answer) => {
  if (asked.url === '/salon.md') return void answer.end(METHOD);
  answer.writeHead(404).end();
});

const about = (p = page) => p.getByRole('complementary', { name: 'À côté' });
const box = (p = page) => p.getByRole('dialog').last();
const agents = async () => (await ada.get(`${c.api}/work`)).body.agents;
const skills = async () => (await ada.get(`${c.api}/skills`)).body;
const skillsOf = async (id: string) =>
  (await agents()).find((a: { id: string }) => a.id === id).definition.skills;
const open = async (p: Page, agent = nora) => {
  await p.goto(`${s.world.url}${c.at}/agents/${agent}?beside=about`);
  await about(p).getByRole('heading', { name: 'Compétences' }).waitFor();
};
const bring = async () => {
  await about().getByRole('button', { name: 'Ajouter une compétence' }).click();
  await box().getByRole('button', { name: 'Importer' }).click();
};

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  bob = await s.world.person('bob', 'fr');
  c = await s.company(ada);
  await s.world.join(c.api, ada, bob, 'member');
  const all = await agents();
  const id = (name: string) =>
    all.find((a: { definition: { name: string } }) => a.definition.name === name).id;
  [nora, basile] = [id('Nora'), id('Basile')];
  folder = await mkdtemp(join(tmpdir(), 'skill-'));
  const top = join(folder, 'preparer-un-salon');
  await mkdir(join(top, 'documents'), { recursive: true });
  await writeFile(join(top, 'SKILL.md'), METHOD);
  await writeFile(join(top, 'documents', 'stand.md'), 'Trois mètres sur deux.');
  await writeFile(join(top, 'etiquettes.py'), 'print(1)');
  await writeFile(join(top, '.cache'), 'x');
  await new Promise<void>((ok) => elsewhere.listen(0, '127.0.0.1', ok));
  link = `http://127.0.0.1:${(elsewhere.address() as { port: number }).port}`;
  page = await s.open(`${c.at}/today`, { as: ada });
});
afterAll(async () => {
  elsewhere.close();
  await s?.stop();
  await rm(folder, { recursive: true, force: true });
});

test('1 and 2. a folder is read, looked at and corrected; nothing is given before', async () => {
  await open(page);
  await bring();
  await shot(page, 'bring');
  await box()
    .getByLabel('Choisir un dossier')
    .last()
    .setInputFiles(join(folder, 'preparer-un-salon'));
  await box().getByRole('heading', { name: 'Relire avant d’ajouter' }).waitFor();
  expect(await box().getByLabel('Nom de la compétence').inputValue()).toBe('Préparer un salon');
  expect(await box().getByLabel('Quand s’en servir').inputValue()).toMatch(
    /^Quand un salon approche/,
  );
  await box().getByRole('button', { name: 'Retirer documents/stand.md' }).waitFor();
  await box()
    .getByText(/Un programme\. Suscito ne le lance jamais/)
    .waitFor();
  await box().locator('.cm-content').waitFor();
  expect(await written(box().getByRole('textbox', { name: 'Comment s’y prendre' }))).toContain(
    '2. Choisir trois meubles, pas plus',
  );
  await shot(page, 'reread');
  await box().getByRole('button', { name: 'Ajouter', exact: true }).scrollIntoViewIfNeeded();
  await shot(page, 'reread-end');
  expect(await skills()).toEqual([]);

  await box().getByLabel('Nom de la compétence').fill('Préparer un salon');
  await box().getByRole('button', { name: 'Retirer etiquettes.py' }).click();
  await box().getByRole('button', { name: 'Ajouter', exact: true }).click();
  await about()
    .getByRole('button', { name: /^Préparer un salon/ })
    .waitFor();
  const [made] = await skills();
  expect(await skillsOf(nora)).toEqual([made.id]);
  const whole = (await ada.get(`${c.api}/skills/${made.id}`)).body;
  expect(whole.documents.map((d: { name: string }) => d.name)).toEqual(['documents/stand.md']);
  await shot(page, 'listed');
});

test('7. what cannot be read says why, and one tries again', async () => {
  await bring();
  const field = box().getByLabel('Ou un lien');
  await field.fill(`${link}/rien.md`);
  await field.press('Enter');
  await box()
    .getByText(/Rien ne s’ouvre à cette adresse/)
    .waitFor();
  await box()
    .getByLabel('Choisir un fichier')
    .last()
    .setInputFiles([{ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('x') }]);
  await box()
    .getByText(/Aucune compétence ici/)
    .waitFor();
  await shot(page, 'refused');
  // The same as the one that is there: its name is taken, and it is said.
  await field.fill(`${link}/salon.md`);
  await box().getByRole('button', { name: 'Lire', exact: true }).click();
  await box().getByRole('heading', { name: 'Relire avant d’ajouter' }).waitFor();
  await box().getByLabel('Nom de la compétence').fill('préparer un salon');
  await box().getByRole('button', { name: 'Ajouter', exact: true }).click();
  await box()
    .getByText(/porte déjà ce nom/)
    .waitFor();
  await box().getByLabel('Nom de la compétence').fill('Salon, en court');
  await box().getByRole('button', { name: 'Ajouter', exact: true }).click();
  await about()
    .getByRole('button', { name: /^Salon, en court/ })
    .waitFor();
  const short = (await skills()).find((x: { name: string }) => x.name === 'Salon, en court');
  expect(short.origin).toBe(`${link}/salon.md`);
});

test('5 and 6. one already here is given to another, corrected once, then to the whole company', async () => {
  await open(page, basile);
  await about().getByRole('button', { name: 'Ajouter une compétence' }).click();
  await box().getByRole('button', { name: 'Déjà dans l’entreprise' }).click();
  await shot(page, 'here');
  await box().getByRole('button', { name: 'Donner Préparer un salon' }).click();
  await box().waitFor({ state: 'detached' });
  await about()
    .getByRole('button', { name: /^Préparer un salon/ })
    .click();
  await box().getByText('Nora', { exact: true }).waitFor();
  await box().getByLabel('Quand s’en servir').fill('Avant chaque salon.');
  await box().getByRole('combobox', { name: 'Donner à…' }).selectOption('everyone');
  await box().getByText('stand.md').first().waitFor();
  await box().getByText('Donnée à').scrollIntoViewIfNeeded();
  await shot(page, 'one');
  await box().getByRole('button', { name: 'Enregistrer' }).click();
  await box().waitFor({ state: 'detached' });
  const one = (await skills()).find((x: { name: string }) => x.name === 'Préparer un salon');
  expect(one).toMatchObject({ about: 'Avant chaque salon.', everyone: true });
  expect(await skillsOf(nora)).toContain(one.id);
  expect(await skillsOf(basile)).toEqual([one.id]);

  // Taken back from him: he still has it, with everyone.
  await about()
    .getByRole('button', { name: /^Préparer un salon/ })
    .click();
  await box().getByRole('button', { name: 'Reprendre à Basile' }).click();
  await box().getByRole('button', { name: 'Enregistrer' }).click();
  await box().waitFor({ state: 'detached' });
  await about().getByText('Toute l’entreprise').waitFor();
  expect(await skillsOf(basile)).toEqual([]);
});

test('9. who does not manage reads it, and changes nothing', async () => {
  const his = await s.open(`${c.at}/agents/${nora}?beside=about`, { as: bob });
  await about(his)
    .getByRole('button', { name: /^Préparer un salon/ })
    .click();
  await box(his).locator('.wri-read').waitFor();
  expect(
    await box(his)
      .getByRole('button', { name: /Enregistrer|Supprimer|Reprendre/ })
      .count(),
  ).toBe(0);
  await box(his)
    .getByRole('button', { name: /Ouvrir .*stand\.md/ })
    .click();
  await his.getByText('Trois mètres sur deux.').waitFor();
  await his.close();
});

test('5. deleted, it leaves all, once one is told how many have it', async () => {
  await open(page);
  await about()
    .getByRole('button', { name: /^Salon, en court/ })
    .click();
  await box().getByRole('button', { name: 'Supprimer' }).click();
  await page.getByText(/Celui qui l’a ne l’aura plus/).waitFor();
  await box().getByRole('button', { name: 'Supprimer' }).click();
  await about()
    .getByRole('button', { name: /^Salon, en court/ })
    .waitFor({ state: 'detached' });
  expect(await skills()).toHaveLength(1);
});

test('10. on a phone in English, on a tablet in the dark, without a mouse', async () => {
  const wide = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const phone = await s.open(`${c.at}/agents/${nora}?beside=about`, {
    as: ada,
    size: PHONE,
    lang: 'en',
  });
  await phone.getByRole('button', { name: 'Add a skill' }).tap();
  await box(phone).getByRole('button', { name: 'Import' }).tap();
  await shot(phone, 'phone-bring');
  await box(phone).getByRole('textbox', { name: 'Or a link' }).fill(`${link}/salon.md`);
  await box(phone).getByRole('button', { name: 'Read', exact: true }).tap();
  await box(phone).getByRole('heading', { name: 'Read it before adding' }).waitFor();
  await shot(phone, 'phone-reread');
  expect(await wide(phone)).toBeLessThanOrEqual(0);
  await phone.close();

  const tablet = await s.open(`${c.at}/agents/${nora}?beside=about`, {
    as: ada,
    size: { width: 1024, height: 768 },
    theme: 'dark',
  });
  const add = tablet.getByRole('button', { name: 'Ajouter une compétence' });
  await add.focus();
  await tablet.keyboard.press('Enter');
  await box(tablet).getByRole('button', { name: 'Importer' }).focus();
  await tablet.keyboard.press('Enter');
  await shot(tablet, 'tablet-bring');
  await tablet.keyboard.press('Escape');
  await box(tablet).waitFor({ state: 'detached' });
  await tablet.getByRole('button', { name: /^Préparer un salon/ }).click();
  await box(tablet).locator('.cm-content').waitFor();
  await shot(tablet, 'tablet-one');
  expect(await wide(tablet)).toBeLessThanOrEqual(0);
  await tablet.close();
});
