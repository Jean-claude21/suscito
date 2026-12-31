import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { until } from '../../server/test/world.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let lea: Person;
let api: string;
let at: string;
let page: Page;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  await p.waitForTimeout(250);
  if (shots) await p.screenshot({ path: `${shots}/${name}.png` });
};
const whole = async (p: Page, name: string) => {
  const size = p.viewportSize()!;
  const height = await p.evaluate(
    () => Math.max(...[...document.querySelectorAll('.sc')].map((e) => e.scrollHeight)) + 160,
  );
  await p.setViewportSize({ width: size.width, height });
  await shot(p, name);
  await p.setViewportSize(size);
};
const nothingOver = async (p: Page) =>
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
const second = (p: Page) => p.locator('#second');

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  lea = await s.world.person('Lea', 'fr');
  const { body } = await lea.post('/v1/companies', { name: 'Mon entreprise' });
  [api, at] = [`/v1/c/${body.id}`, `/c/${body.id}`];
  page = await s.open(`${at}/today`, { as: lea });
}, 60_000);
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
  expect(s?.world.errors).toEqual([]);
});

test('1. an empty company says where to begin, and shows three shapes', async () => {
  await page.getByRole('heading', { name: 'Votre entreprise est vide' }).waitFor();
  expect(await page.getByRole('heading', { name: 'Les premiers pas' }).count()).toBe(0);
  await shot(page, '01-empty');
  await page.getByRole('link', { name: 'Comment ça marche' }).click();
  await page.getByRole('heading', { level: 1, name: 'Comment ça marche' }).waitFor();
  expect(await page.locator('.how1 ol > li').count()).toBe(5);
  // Each word beside what it means, in a few lines.
  expect((await page.locator('.how1 dl').boundingBox())!.height).toBeLessThan(320);
  await whole(page, '01-how');
  await page.goBack();
  await page.getByRole('link', { name: 'Partir d’un modèle' }).click();
  await page.getByRole('heading', { name: 'Quelle forme a votre entreprise ?' }).waitFor();
  expect(await page.locator('.mdl .ln1').count()).toBe(3);
  await shot(page, '02-shapes');
});

test('2. each answer changes what is shown; nothing exists yet', async () => {
  await page.getByRole('link', { name: /Je travaille seul/ }).click();
  await page.getByRole('heading', { level: 1, name: 'Je travaille seul' }).waitFor();
  const shown = page.locator('.mdp');
  await shown.getByRole('textbox', { name: 'Nom de Temps passé' }).waitFor();
  await shown.getByText('Pas d’équipe ni d’organigramme').waitFor();
  await page.getByRole('button', { name: 'Des projets au forfait' }).click();
  await shown.getByRole('textbox', { name: 'Nom de Projets' }).waitFor();
  expect(await shown.getByRole('textbox', { name: 'Nom de Temps passé' }).count()).toBe(0);
  await page.getByRole('button', { name: 'On me recommande' }).click();
  await shown.getByText('On vous recommande : vous notez la demande').waitFor();
  // What an agent would follow is read whole before anything is there.
  await shown.getByText('Sa méthode : Préparer un devis').click();
  await shown.getByText('Prendre chaque prix au Catalogue').waitFor();
  await whole(page, '03-solo');
  await shot(page, '03-solo-screen');
  // One is taken out, another is called otherwise: the way follows.
  await page.getByRole('checkbox', { name: 'Installer Sol' }).uncheck();
  const late = shown.locator('.way1 li', { hasText: 'Un retard' });
  await late.getByText('Vous', { exact: true }).waitFor();
  const iris = shown.getByRole('textbox', { name: 'Nom de Iris' });
  await iris.fill('Ambre');
  await iris.press('Enter');
  await shown.locator('.way1').getByText('Ambre').first().waitFor();
  expect((await lea.get(`${api}/models`)).body).toEqual([]);
  await shot(page, '04-solo-less');
});

test('3. all comes at once; the first days say what to do, on real pages', async () => {
  await page.getByRole('button', { name: 'Installer', exact: true }).click();
  await page.getByRole('heading', { name: 'Pour commencer' }).waitFor();
  const { agents, teams } = (await lea.get(`${api}/work`)).body;
  expect([agents.map((a: { definition: { name: string } }) => a.definition.name), teams]).toEqual([
    ['Ambre'],
    [],
  ]);
  const first = page.locator('.first5');
  await first.getByText('0 sur 5').waitFor();
  expect(await page.getByRole('heading', { name: 'Les premiers pas' }).count()).toBe(0);
  await whole(page, '05-today');
  // What comes ready made calls for no second look.
  expect(await page.getByText('peut se réveiller lui-même').count()).toBe(0);
  const leads = [
    [/Écrire votre premier client/, /^Clients$/],
    [/Mettre votre nom/, /Documents$/],
    [/Relier l’ordinateur/, /./],
    [/Dire à Ambre comment vous faites/, /^Ambre/],
    [/Regarder vos objectifs/, /^Objectifs/],
  ] as const;
  for (const [i, [name, title]] of leads.entries()) {
    await first.getByRole('link', { name }).click();
    await page.waitForURL((u) => !u.pathname.endsWith('/today'));
    await page.getByRole('heading', { level: 1, name: title }).first().waitFor();
    // It opens where one links it, not on a page where one looks for it.
    if (i === 2) await page.getByRole('dialog', { name: 'Relier mon ordinateur' }).waitFor();
    if (i === 3) {
      const box = page.getByRole('dialog', { name: 'Préparer un devis' });
      await box.locator('.cm-line', { hasText: 'Prendre chaque prix au Catalogue' }).waitFor();
    }
    await shot(page, `06-first-${i + 1}`);
    await page.goto(`${s.world.url}${at}/today`);
    await first.waitFor();
  }
  // What can be checked is ticked once done, the rest once opened.
  await first.getByText('3 sur 5').waitFor();
  const clients = (await lea.get(`${api}/models`)).body.find(
    (m: { name: string }) => m.name === 'Clients',
  );
  await lea.post(`${api}/changes`, {
    ops: [{ kind: 'record.create', model: clients.id, values: { title: 'Atelier Brun' } }],
  });
  await page.reload();
  await first.getByText('4 sur 5').waitFor();
  await shot(page, '07-four');
});

test('without a computer, an agent says what is missing, and leads there', async () => {
  await page.goto(`${s.world.url}${at}/today`);
  await page.getByRole('textbox', { name: 'Que faut-il faire' }).fill('Prépare un devis');
  await page.keyboard.press('Enter');
  await page.getByText('Ambre ne peut pas encore réfléchir : aucun ordinateur').waitFor();
  await shot(page, '07-no-computer');
  await page.getByRole('main').getByRole('link', { name: 'Relier mon ordinateur' }).click();
  const box = page.getByRole('dialog', { name: 'Relier mon ordinateur' });
  await box.waitFor();
  // Closed, it stays closed.
  await page.keyboard.press('Escape');
  await box.waitFor({ state: 'detached' });
  await page.waitForURL((u) => !u.search);
});

test('4. alone: neither team nor chart in the menu, until one is made', async () => {
  await page.goto(`${s.world.url}${at}/company`);
  await page.getByRole('heading', { level: 1, name: 'Objectifs' }).waitFor();
  const bar = second(page);
  expect(await bar.getByRole('link', { name: 'Organigramme' }).count()).toBe(0);
  expect(await bar.getByRole('heading', { name: 'Équipes' }).count()).toBe(0);
  await bar.getByRole('link', { name: 'Modèles d’entreprise' }).waitFor();
  await page.getByText('Faire accepter cinq devis').first().waitFor();
  await shot(page, '08-alone');
  await bar.getByRole('button', { name: 'Créer une équipe' }).click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
});

test('5. the example is seen before it goes, and comes back', async () => {
  await page.goto(`${s.world.url}${at}/today`);
  await page.getByRole('button', { name: 'Retirer l’exemple' }).click();
  const box = page.getByRole('dialog');
  await box.getByText('Studio Nova (exemple)').waitFor();
  expect(await box.getByText('Atelier Brun').count()).toBe(0);
  await shot(page, '09-example');
  await box.getByRole('button', { name: 'Retirer 3 fiches' }).click();
  await page.getByText('Exemple retiré').waitFor();
  await until(async () => (await lea.get(`${api}/start`)).body.sample === 0);
  await page.locator('#toast').getByRole('button', { name: 'Annuler' }).click();
  await until(async () => (await lea.get(`${api}/start`)).body.sample === 3);
  await page.getByText('Un exemple est en place').waitFor();
  await page.getByRole('button', { name: 'Ne plus montrer' }).click();
  await page.getByRole('heading', { name: 'Pour commencer' }).waitFor({ state: 'detached' });
});

test('6. what is here is kept, and said; a second time, there is nothing to add', async () => {
  await page.goto(`${s.world.url}${at}/models/craft`);
  await page.getByText('Ce qui existe est gardé').waitFor();
  await page.getByText('L’application Clients et devis, avec ses fiches').waitFor();
  await whole(page, '10-kept');
  await page.getByRole('button', { name: 'Installer', exact: true }).click();
  await page.waitForURL(/today$/);
  await page.goto(`${s.world.url}${at}/models/craft`);
  await page.getByText('Tout est déjà là').waitFor();
  expect(await page.getByRole('button', { name: 'Installer', exact: true }).isDisabled()).toBe(
    true,
  );
  await second(page).getByRole('link', { name: 'Organigramme' }).waitFor();
});

test('7. on a tablet, on a phone, in English, in the dark, and with the keyboard', async () => {
  const eve = await s.world.person('Eve', 'en');
  const { body } = await eve.post('/v1/companies', { name: 'Good meals' });
  const to = `/c/${body.id}/models/meals`;
  const tablet = await s.open(to, { as: eve, lang: 'en', size: { width: 1024, height: 768 } });
  await tablet.getByRole('heading', { level: 1, name: 'A meals association' }).waitFor();
  await nothingOver(tablet);
  await whole(tablet, '11-tablet-en');
  const phone = await s.open(to, { as: eve, lang: 'en', size: PHONE, theme: 'dark' });
  await phone.getByRole('heading', { level: 1, name: 'A meals association' }).waitFor();
  await nothingOver(phone);
  await whole(phone, '12-phone-dark');
  const both = phone.getByRole('button', { name: 'Both' }).first();
  await both.focus();
  await phone.keyboard.press('Enter');
  await phone.getByText('The meal is served here').waitFor();
  await phone.getByRole('checkbox', { name: 'Install Volunteers' }).focus();
  await phone.keyboard.press('Space');
  await until(async () => !(await phone.getByLabel('Install Volunteers').isChecked()));
  await phone.getByRole('button', { name: 'Install', exact: true }).focus();
  await phone.keyboard.press('Enter');
  await phone.getByRole('heading', { name: 'To begin' }).waitFor();
  await nothingOver(phone);
  await whole(phone, '13-phone-today');
  await phone.getByRole('link', { name: 'How it works' }).focus();
  await phone.keyboard.press('Enter');
  await phone.getByText('You correct once. Your company remembers.').waitFor();
  await nothingOver(phone);
  await whole(phone, '14-phone-how');
  const bob = await s.world.person('Bob', 'en');
  await s.world.join(`/v1/c/${body.id}`, eve, bob, 'member');
  const his = await s.open(to, { as: bob, lang: 'en' });
  await his.getByText('Your role does not allow').waitFor();
});
