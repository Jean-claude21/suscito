import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { MailCome } from '../../server/src/platform/mail-in.ts';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let c: { id: string; api: string; at: string };
let page: Page;
/** The service that receives: what it tells is what arrived last. */
let arrived: MailCome;
const mailIn = {
  domain: 'in.example.org',
  told: () => ({ to: arrived.to, read: () => Promise.resolve(arrived) }),
};
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(250);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
const fits = async (p: Page) => {
  for (const width of [DESK.width, 1024, PHONE.width]) {
    await p.setViewportSize({ width, height: 850 });
    const over = await p.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(over).toBeLessThanOrEqual(0);
  }
  await p.setViewportSize(DESK);
};

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage({ mailIn });
  ada = await s.world.person('ada', 'fr');
  c = await s.company(ada, 'Maison Claire');
  page = await s.open('/', { as: ada });
}, 90_000);
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('an address is made with the keyboard, and what is sent there opens a case with its file', async () => {
  await page.goto(`${s.world.url}${c.at}/connections`);
  await page.getByRole('button', { name: 'Créer l’adresse e-mail' }).scrollIntoViewIfNeeded();
  await shot(page, 'none');
  await page.getByRole('button', { name: 'Créer l’adresse e-mail' }).focus();
  await page.keyboard.press('Enter');
  const line = page.getByRole('textbox', { name: 'Adresse e-mail' });
  await line.waitFor();
  const address = await line.inputValue();
  expect(address).toMatch(/^maison-claire-[0-9a-f]{10}@in\.example\.org$/);
  await line.scrollIntoViewIfNeeded();
  await shot(page, 'made');
  await fits(page);

  arrived = {
    id: '<1@x>',
    from: 'Léa Roy <lea@example.org>',
    to: [address],
    subject: 'Horaires de lundi',
    text: 'Bonjour, êtes-vous ouverts lundi matin ? Je joins le plan.',
    html: '',
    headers: {},
    files: [
      {
        name: 'plan.txt',
        size: 5,
        bytes: () => Promise.resolve(new TextEncoder().encode('plan!')),
      },
      { name: 'film.mov', size: 90 * 2 ** 20, bytes: () => Promise.reject(new Error('never')) },
    ],
  };
  expect((await fetch(`${s.world.url}/in/mail`, { method: 'POST', body: '{}' })).status).toBe(202);
  await page.goto(`${s.world.url}${c.at}/cases`);
  await page.getByText('Horaires de lundi').first().click();
  await page.getByText('Je joins le plan', { exact: false }).first().waitFor();
  await page.getByText('plan.txt').first().waitFor();
  await page.getByText('Non gardé, trop lourd ou illisible : film.mov').waitFor();
  await shot(page, 'case');
  await fits(page);
});

test('it is changed, then taken away; who does not manage does not see it', async () => {
  await page.goto(`${s.world.url}${c.at}/connections`);
  const line = page.getByRole('textbox', { name: 'Adresse e-mail' });
  const before = await line.inputValue();
  await page.getByRole('button', { name: 'Changer d’adresse' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Changer d’adresse' }).click();
  await expect.poll(() => line.inputValue()).not.toBe(before);
  const way = page.locator('.way').first();
  await way.getByRole('button', { name: 'Retirer' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Retirer' }).click();
  await page.getByRole('button', { name: 'Créer l’adresse e-mail' }).waitFor();
  const bob = await s.world.person('bob', 'en');
  await s.world.join(c.api, ada, bob, 'member');
  const his = await s.open(`${c.at}/connections`, { as: bob, lang: 'en' });
  await his.getByRole('heading', { name: 'Your assistants' }).waitFor();
  expect(await his.getByRole('heading', { name: 'Messages from outside' }).count()).toBe(0);
});

test('in English, in the dark, on a phone', async () => {
  const eve = await s.world.person('eve', 'en');
  const hers = await s.company(eve, 'House');
  await eve.post(`${hers.api}/mail`);
  const phone = await s.open(`${hers.at}/connections`, {
    as: eve,
    size: PHONE,
    lang: 'en',
    theme: 'dark',
  });
  await phone.getByRole('textbox', { name: 'E-mail address' }).scrollIntoViewIfNeeded();
  await shot(phone, 'phone');
});
