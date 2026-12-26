import { createServer, type Server } from 'node:http';
import { mkdir } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { until } from '../../server/test/world.ts';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let page: Page;
let http: Server;
let answers = 200;
const got: { title: string }[] = [];
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  const size = p.viewportSize()!;
  await p.setViewportSize({ width: size.width, height: 1150 });
  await p.waitForTimeout(250);
  await p.screenshot({ path: `${shots}/${name}.png` });
  await p.setViewportSize(size);
};
const kept = async () => (await ada.get('/v1/me/notices')).body;

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  http = createServer((request, answer) => {
    let body = '';
    request.on('data', (p) => (body += p));
    request.on('end', () => {
      if (answers === 200) got.push(JSON.parse(body));
      answer.writeHead(answers).end();
    });
  });
  await new Promise<void>((ok) => http.listen(0, '127.0.0.1', ok));
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  c = await s.company(ada);
  page = await s.open(`${c.at}/account`, { as: ada });
}, 90_000);
afterAll(async () => {
  http?.close();
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('2. a room is connected by its address, and refused when it does not answer', async () => {
  await page.getByRole('button', { name: 'Relier un salon' }).click();
  const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}/x`;
  answers = 404;
  await page.getByLabel('Adresse du salon').fill(url);
  await page.getByLabel('Son nom').fill('Équipe boutique');
  await shot(page, 'add');
  await page.keyboard.press('Enter');
  await page.getByText('Ce salon n’a pas pris le message').waitFor();
  s.complaints.length = 0;
  answers = 200;
  await page.getByRole('button', { name: 'Envoyer un premier message' }).click();
  await page.getByRole('columnheader', { name: 'Équipe boutique' }).waitFor();
  expect(got).toMatchObject([{ title: 'C’est prêt' }]);
});

test('4 and 5. what, where and when: kept at each touch, by keyboard too', async () => {
  const box = (name: string) => page.getByRole('checkbox', { name });
  await box('Un message, Équipe boutique').focus();
  await page.keyboard.press('Space');
  await box('Le point, un rappel, un problème, E-mail').click();
  await box('Le point, un rappel, un problème, Appareil').click();
  expect(await box('Un message, E-mail').count()).toBe(0);
  await until(async () => (await kept()).wishes.briefing.length === 1 || undefined);
  expect((await kept()).wishes).toEqual({
    decision: ['device', 'mail', 'room'],
    briefing: ['room'],
    message: ['device', 'room'],
  });
  await page.getByRole('button', { name: 'À mes heures' }).click();
  await page.getByRole('button', { name: 'samedi' }).click();
  await page.getByRole('combobox', { name: /^De/ }).selectOption({ label: '9 h' });
  await page.getByRole('combobox', { name: /^À/ }).selectOption({ label: '18 h' });
  const hours = { from: 9, to: 18, days: [1, 2, 3, 4, 5, 6] };
  await until(async () => (await kept()).hours?.to === 18 || undefined);
  expect((await kept()).hours).toEqual(hours);
  await page.reload();
  await page.getByRole('button', { name: 'À mes heures', pressed: true }).waitFor();
  expect(await box('Le point, un rappel, un problème, E-mail').isChecked()).toBe(false);
  await shot(page, 'account');
  for (const width of [DESK.width, 1024, PHONE.width]) {
    await page.setViewportSize({ width, height: 850 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize(DESK);
});

test('3 and 8. on a phone, in English, in the dark; it says when a room fails; taken away', async () => {
  await ada.post('/v1/me/notices', {
    wishes: { decision: ['device', 'mail', 'room'], briefing: ['room'], message: [] },
    hours: null,
  });
  answers = 410;
  await page.goto(`${s.world.url}/legal/cookies`);
  await s.world.machine(ada);
  await ada.post(`${c.api}/messages`, { from: 'zoe@example.org', subject: 'Un', text: 'Bonjour' });
  await until(async () => (await kept()).room.failed || undefined);
  s.world.errors.length = 0;
  await ada.post('/v1/me/locale', { locale: 'en' });
  const phone = await s.open(`${c.at}/account`, {
    as: ada,
    size: PHONE,
    theme: 'dark',
    lang: 'en',
  });
  await phone.getByText('No longer takes our messages').waitFor();
  await shot(phone, 'phone');
  await phone.getByRole('button', { name: 'Remove' }).click();
  await phone.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  await phone.getByRole('button', { name: 'Connect a channel' }).waitFor();
  expect((await kept()).room).toBeNull();
});
