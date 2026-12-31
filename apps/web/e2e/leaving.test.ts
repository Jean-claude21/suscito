import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { PASSWORD } from '../../server/test/world.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let lea: Person;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  await p.waitForTimeout(250);
  if (shots) await p.screenshot({ path: `${shots}/${name}.png` });
};
const company = async (who: Person, name: string) =>
  (await who.post('/v1/companies', { name })).body.id as string;

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  lea = await s.world.person('Lea', 'fr');
}, 60_000);
afterAll(async () => {
  await s?.stop();
  expect(s?.world.errors).toEqual([]);
});

test('a company takes another name, then ends once its name is written', async () => {
  const id = await company(lea, 'Atelier');
  const page = await s.open(`/c/${id}/administration?show=company`, { as: lea });
  const name = page.getByLabel('Son nom');
  await name.fill('Atelier Brun');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('link', { name: 'Atelier Brun, Accueil' }).waitFor();
  await shot(page, '01-company');
  await page.getByRole('button', { name: 'Supprimer l’entreprise…' }).click();
  const box = page.getByRole('dialog');
  const yes = box.getByRole('button', { name: 'Supprimer pour toujours' });
  await box.getByLabel('Écrivez « Atelier Brun » pour confirmer').fill('Atelier');
  expect(await yes.isDisabled()).toBe(true);
  await box.getByLabel('Écrivez « Atelier Brun » pour confirmer').fill('Atelier Brun');
  await shot(page, '02-sure');
  await yes.click();
  await page.waitForURL(/\/start$/);
  await page.getByText('Atelier Brun est supprimée.').waitFor();
  await page.getByRole('heading', { name: 'Bienvenue Lea' }).waitFor();
  expect((await lea.get('/v1/me')).body.companies).toEqual([]);
  expect(s.complaints.splice(0)).toEqual([]);
});

test('an account says what leans on it, then goes', async () => {
  const id = await company(lea, 'Studio');
  const page = await s.open(`/c/${id}/account`, { as: lea });
  await page.getByRole('button', { name: 'Supprimer votre compte…' }).click();
  await page.getByText('Vous y êtes seul. Supprimez l’entreprise d’abord.').waitFor();
  await shot(page, '03-held');
  await page
    .getByRole('dialog')
    .getByRole('link', { name: /Studio/ })
    .click();
  await page.getByRole('heading', { level: 1, name: 'L’entreprise' }).waitFor();
  const ada = await s.world.person('Ada', 'fr');
  const shared = await company(ada, 'Commune');
  await s.world.join(`/v1/c/${shared}`, ada, lea, 'member');
  await lea.post(`/v1/c/${id}/erase`, { name: 'Studio' });
  await page.goto(`${s.world.url}/c/${shared}/account`);
  await page.getByRole('button', { name: 'Supprimer votre compte…' }).click();
  const box = page.getByRole('dialog');
  await box.locator('input[name=password]').fill('pas celui-ci du tout');
  await box.getByRole('button', { name: 'Supprimer mon compte' }).click();
  await box.getByText('Ce mot de passe ne va pas.').waitFor();
  await shot(page, '04-password');
  await box.locator('input[name=password]').fill(PASSWORD);
  await box.getByRole('button', { name: 'Supprimer mon compte' }).click();
  await page.waitForURL(`${s.world.url}/`);
  expect((await lea.get('/v1/me')).status).toBe(401);
  // A wrong password, on purpose.
  expect(s.complaints.splice(0).filter((c) => !/400|401|404/.test(c))).toEqual([]);
});

test('on a phone, in English, in the dark', async () => {
  const eve = await s.world.person('Eve', 'en');
  const id = await company(eve, 'Good meals');
  const phone = await s.open(`/c/${id}/administration?show=company`, {
    as: eve,
    lang: 'en',
    size: PHONE,
    theme: 'dark',
  });
  await phone.getByRole('button', { name: 'Delete the company…' }).click();
  await phone.getByLabel('Write “Good meals” to confirm').waitFor();
  await shot(phone, '05-phone');
  expect(await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await phone.keyboard.press('Escape');
  await phone.goto(`${s.world.url}/c/${id}/account`);
  await phone.getByRole('button', { name: 'Delete your account…' }).scrollIntoViewIfNeeded();
  await shot(phone, '06-phone-account');
  expect(s.complaints.splice(0)).toEqual([]);
});
