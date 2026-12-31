import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { until } from '../../server/test/world.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let page: Page;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (shots) await p.screenshot({ path: `${shots}/${name}.png` });
};
const words = (text: string) => ({ mimeType: 'text/plain', buffer: Buffer.from(text) });

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  c = await s.company(ada);
  await s.world.machine(ada);
  page = await s.open(`${c.at}/today`, { as: ada });
}, 60_000);
afterAll(async () => {
  if (shots) await s.see(shots, 'teams');
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('1. an agent opens on its conversation, and stays there', async () => {
  await page
    .locator('#side')
    .getByRole('link', { name: /^Discussions/ })
    .click();
  const side = page.locator('#second');
  await side.getByRole('button', { name: /^Directs/ }).click();
  await side.getByRole('link', { name: /^Nora/ }).click();
  await page.waitForURL(/talk=new/);
  await shot(page, 'agent-new');
  await page.getByRole('textbox', { name: 'Écrire à Nora' }).fill('Bonjour Nora');
  await page.keyboard.press('Enter');
  const log = page.getByRole('log');
  await log.getByText('You said: Bonjour Nora').waitFor();
  const first = new URL(page.url()).searchParams.get('talk')!;

  // Another conversation with her moves: what is read here does not change.
  const { agents } = (await ada.get(`${c.api}/work`)).body;
  const nora = agents.find(
    (a: { definition: { name: string } }) => a.definition.name === 'Nora',
  ).id;
  await ada.post(`${c.api}/talks`, { with: [{ kind: 'agent', id: nora }], text: 'Une autre' });
  const about = page.getByRole('complementary', { name: 'À côté' });
  await about.getByRole('button', { name: 'Nora' }).click();
  await about
    .getByRole('link', { name: /^Une autre/ })
    .last()
    .waitFor();
  expect(new URL(page.url()).searchParams.get('talk')).toBe(first);
  await log.getByText('Bonjour Nora', { exact: true }).waitFor();

  // Coming back, the last one opens.
  await side.getByRole('link', { name: /^Basile/ }).click();
  await page.waitForURL(/talk=new/);
  await side.getByRole('link', { name: /^Nora/ }).click();
  await log.getByText('You said: Une autre').waitFor();
});

test('2, 3 and 7. beside it: what it knows, given and changed without leaving', async () => {
  const about = page.getByRole('complementary', { name: 'À côté' });
  await about
    .locator('input[type=file]')
    .setInputFiles([{ name: 'charte.txt', ...words('We never write in capitals') }]);
  await about.getByRole('button', { name: 'Ouvrir charte.txt' }).waitFor();
  await about.getByRole('button', { name: 'Ajouter une compétence' }).click();
  const box = page.getByRole('dialog');
  await box.getByLabel('Nom de la compétence').fill('Trier');
  await box.getByLabel('Comment s’y prendre').fill('# Trier\n\nLire **tout** avant de classer.');
  await shot(page, 'agent-skill');
  await box.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await about.getByRole('button', { name: /^Trier/ }).waitFor();

  // How it works and how far it goes: on its sheet, one gesture away, and one back.
  await about.getByRole('link', { name: 'Voir sa fiche' }).click();
  await page.getByRole('button', { name: 'Écrire ses consignes' }).click();
  await page.getByRole('textbox', { name: 'Mission' }).fill('Toujours tutoyer.');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('button', { name: 'Changer ce qu’il peut faire' }).click();
  await box
    .getByRole('group', { name: 'Envoyer un e-mail' })
    .getByRole('button', { name: 'Jamais' })
    .click();
  await box.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('definition').filter({ hasText: 'Jamais' }).waitFor();
  await page.getByRole('button', { name: 'Discussion', exact: true }).click();
  const { agents } = (await ada.get(`${c.api}/work`)).body;
  const { definition } = agents.find(
    (a: { definition: { name: string } }) => a.definition.name === 'Nora',
  );
  expect(definition.skills).toHaveLength(1);
  expect(definition.instructions).toBe('Toujours tutoyer.');

  // What was given beside is read at the next answer.
  await page.getByRole('textbox', { name: 'Écrire à Nora' }).fill('Et la charte ?');
  await page.keyboard.press('Enter');
  await page.getByRole('log').getByText('We never write in capitals').waitFor();
  await about.getByRole('button', { name: 'Ouvrir Summary.md' }).first().waitFor();
  await shot(page, 'agent');

  // What the conversation holds is apart from what she knows for good.
  const box2 = page.getByRole('textbox', { name: 'Écrire à Nora' });
  await box2.fill('Voir https://www.example.org/guide/ton, merci');
  await page.keyboard.press('Enter');
  await page
    .getByRole('log')
    .getByRole('link', { name: 'https://www.example.org/guide/ton', exact: true })
    .waitFor();
  await about.getByRole('button', { name: 'Discussion' }).click();
  await about.getByRole('link', { name: 'example.org/guide/ton' }).waitFor();
  await about.getByRole('button', { name: 'Ouvrir Summary.md' }).first().waitFor();
  expect(await about.getByRole('button', { name: 'Ouvrir charte.txt' }).count()).toBe(0);
  await page.waitForTimeout(300);
  await shot(page, 'talk-media');
  await about.getByRole('button', { name: 'Voir le message' }).last().click();
  await page.locator('.mg.shown').getByText('example.org').waitFor();
  expect(new URL(page.url()).searchParams.get('message')).toBe(null);
  await about.getByRole('button', { name: 'Fermer' }).click();
  expect(await about.count()).toBe(0);
  await page.getByRole('button', { name: 'Ouvrir le panneau' }).click();
  await about.waitFor();
  await about.getByRole('button', { name: 'Nora' }).click();
});

test('4 and 5. a team is made; what it shares reaches its agents', async () => {
  await page.goto(`${s.world.url}${c.at}/teams`);
  await shot(page, 'teams-none');
  await page
    .locator('#second')
    .getByRole('button', { name: /^(Nouvelle|Créer une) équipe$/ })
    .click();
  const box = page.getByRole('dialog');
  await box.getByLabel('Son nom').fill('Contenu');
  await box.getByLabel('À quoi elle sert').fill('Une annonce claire par semaine.');
  await box.getByRole('checkbox', { name: /Nora/ }).check();
  await box.getByRole('checkbox', { name: /ada/ }).check();
  await shot(page, 'team-form');
  await box.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('heading', { level: 1, name: 'Contenu' }).waitFor();
  const main = page.getByRole('main');
  const picture = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 600, height: 400 });
    const x = canvas.getContext('2d')!;
    x.fillStyle = '#c9a26b';
    x.fillRect(0, 0, 600, 400);
    x.fillStyle = '#0c5f73';
    x.fillRect(150, 100, 300, 200);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  await main.locator('input[type=file]').setInputFiles([
    { name: 'visuel.png', mimeType: 'image/png', buffer: Buffer.from(picture, 'base64') },
    { name: 'tarifs.csv', mimeType: 'text/csv', buffer: Buffer.from('nom;prix\nA;12') },
  ]);
  await main.getByRole('button', { name: 'Ouvrir tarifs.csv' }).waitFor();
  await main.getByRole('button', { name: 'Ajouter une compétence' }).click();
  await box.getByLabel('Nom de la compétence').fill('Écrire une annonce');
  await box.getByLabel('Comment s’y prendre').fill('Une idée, un exemple, un geste à faire.');
  await box.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await main.getByRole('button', { name: /^Écrire une annonce/ }).waitFor();
  await page.waitForTimeout(300);
  await shot(page, 'team');

  await main.getByRole('link', { name: /^Nora/ }).click();
  const about = page.getByRole('complementary', { name: 'À côté' });
  await about.getByRole('button', { name: 'Nora' }).click();
  await about.getByRole('button', { name: 'Ouvrir tarifs.csv' }).waitFor();
  await about.getByText('De l’équipe Contenu').waitFor();
  await page.waitForTimeout(300);
  await shot(page, 'agent-in-team');

  const { teams } = (await ada.get(`${c.api}/work`)).body;
  expect(teams[0].definition.members).toHaveLength(2);
  await page.goto(`${s.world.url}${c.at}/teams`);
  await page.getByRole('main').getByRole('link', { name: 'Contenu' }).first().waitFor();
  await shot(page, 'teams');
});

test('8. on a phone: the faces, then the conversation, then what it knows over it', async () => {
  const phone = await s.open(`${c.at}/talks`, { as: ada, size: PHONE, theme: 'dark' });
  await phone.getByRole('button', { name: /^Directs/ }).click();
  await phone.locator('#second').getByRole('link', { name: 'Nora' }).click();
  await phone.getByRole('log').getByText('Et la charte ?').first().waitFor();
  const about = phone.getByRole('complementary', { name: 'À côté' });
  expect(await about.count()).toBe(0);
  await phone.getByRole('button', { name: 'Ouvrir le panneau' }).click();
  await about.getByRole('button', { name: 'Ouvrir Summary.md' }).first().waitFor();
  await phone.waitForTimeout(300);
  await shot(phone, 'talk-media-phone');
  await about.getByRole('button', { name: 'Nora' }).click();
  await about.getByRole('button', { name: 'Ouvrir tarifs.csv' }).waitFor();
  await phone.waitForTimeout(300);
  await shot(phone, 'agent-phone');
  await phone.goBack();
  await until(async () => (await about.count()) === 0);
  await phone.goto(`${s.world.url}${c.at}/teams`);
  await phone.getByRole('main').getByRole('link', { name: 'Contenu' }).first().click();
  await phone.getByRole('heading', { level: 1, name: 'Contenu' }).waitFor();
  await phone.waitForTimeout(300);
  await shot(phone, 'team-phone');
});

test('10. every file and link in one place, by kind, with the way back', async () => {
  await page.goto(`${s.world.url}${c.at}/files`);
  const main = page.getByRole('main');
  await main.getByRole('heading', { name: 'Images' }).waitFor();
  await main.getByRole('heading', { name: 'Tableaux' }).waitFor();
  await main.getByRole('link', { name: 'example.org/guide/ton' }).waitFor();
  await page.waitForTimeout(400);
  await shot(page, 'files');
  await main.getByRole('searchbox').fill('summ');
  await expect.poll(() => main.getByRole('heading', { name: 'Images' }).count()).toBe(0);
  await main.getByRole('button', { name: 'Ouvrir Summary.md' }).first().click();
  await page.getByRole('dialog').getByRole('link', { name: 'Voir le message' }).click();
  await page.locator('.mg.shown').getByText('Here is what I read').waitFor();
  await page.goBack();
  await main.getByRole('button', { name: 'Liens' }).click();
  await main.getByRole('link', { name: 'example.org/guide/ton' }).waitFor();
  await main.getByRole('searchbox').fill('introuvable');
  await main.getByText('Rien à ce nom.').waitFor();
  const phone = await s.open(`${c.at}/files`, { as: ada, size: PHONE, theme: 'dark' });
  await phone.getByRole('heading', { name: 'Images' }).waitFor();
  await phone.waitForTimeout(400);
  await shot(phone, 'files-phone');
});
