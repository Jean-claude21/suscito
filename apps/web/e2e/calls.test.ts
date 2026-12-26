import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { fakeVoice } from '../../server/test/voice.ts';
import { until } from '../../server/test/world.ts';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

const fake = fakeVoice();
let s: Stage;
let ada: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let nora: string;
let page: Page;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(250);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
const line = () => fake.lines.at(-1)!;
const bar = (p: Page) => p.getByRole('region', { name: /Appel avec|Call with/ });
/** The agent hears something: the line is open, both ways. */
const reached = (n: number) =>
  until(async () => fake.lines.length === n && fake.lines[n - 1]!.heard > 0);

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage({ voice: fake.voice, voiceSeconds: 3600 });
  ada = await s.world.person('ada', 'fr');
  c = await s.company(ada);
  nora = (await ada.get(`${c.api}/work`)).body.agents.find(
    (a: { definition: { name: string } }) => a.definition.name === 'Nora',
  ).id;
  page = await s.open(`${c.at}/agents/${nora}`, { as: ada, mic: true });
}, 90_000);
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('2, 3 and 10. one calls, speaks, writes, and sees what it opens', async () => {
  const model = (await ada.get(`${c.api}/models`)).body[0].id;
  await ada.post(`${c.api}/changes`, {
    ops: [
      { kind: 'record.create', model, values: { title: 'Zoé Martin', email: 'zoe@example.org' } },
    ],
  });
  const zoe = (await ada.get(`${c.api}/search?q=zoe`)).body[0];
  const call = page.getByRole('button', { name: 'Appeler Nora' });
  await call.focus();
  await page.keyboard.press('Enter');
  await reached(1);
  await bar(page).getByText('Vous écoute').waitFor();
  await shot(page, 'listens');
  fake.exchange('Qui est Zoé ?', 'Zoé Martin est une cliente. Je vous ouvre sa fiche.');
  await bar(page).getByText('Je vous ouvre sa fiche.').waitFor();
  const log = page.getByRole('log');
  await log.getByText('Qui est Zoé ?').waitFor();
  await shot(page, 'said');

  const box = page.getByRole('textbox', { name: 'Écrire à Nora' });
  await box.fill('zoe.martin@example.org');
  await page.keyboard.press('Enter');
  await until(async () => line().notes.includes('zoe.martin@example.org'));
  await log.getByText('zoe.martin@example.org').waitFor();
  expect(await box.inputValue()).toBe('');

  await line().tool({ name: 'open_on_screen', given: { kind: 'record', id: zoe.id } });
  await page.waitForURL(`**/base/${model}/${zoe.id}`);
  await page.getByRole('heading', { name: 'Zoé Martin' }).first().waitFor();
  await bar(page).waitFor();
  await shot(page, 'record');

  // Off, nothing leaves any more; what is heard goes on.
  await bar(page).getByRole('button', { name: 'Couper le micro' }).click();
  await until(async () => line().notes.includes('quiet'));
  const before = line().heard;
  await page.waitForTimeout(300);
  expect(line().heard - before).toBeLessThan(2560);
  await bar(page).getByText('Micro coupé').waitFor();
  await bar(page).getByRole('button', { name: 'Rouvrir le micro' }).click();

  await bar(page).getByRole('link', { name: 'Nora' }).click();
  await page.getByRole('log').getByText('Qui est Zoé ?').waitFor();
  await bar(page).getByRole('button', { name: 'Raccrocher' }).click();
  await bar(page).waitFor({ state: 'detached' });
  await page
    .getByRole('log')
    .getByText(/Appel de \d+ s/)
    .waitFor();
  await until(async () => line().notes.includes('closed'));
  await shot(page, 'ended');
  for (const width of [DESK.width, 1024, PHONE.width]) {
    await page.setViewportSize({ width, height: 850 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize(DESK);
});

test('7. what cuts it is said, and one may call again', async () => {
  await page.getByRole('button', { name: 'Appeler Nora' }).click();
  await reached(2);
  line().over('lost');
  await page.getByText(/La ligne a été coupée. Ce qui a été dit est gardé/).waitFor();
  fake.state.full = true;
  await page.getByRole('button', { name: 'Appeler Nora' }).click();
  await page.getByText(/Le service de voix est complet en ce moment. Réessayez/).waitFor();
  await shot(page, 'full');
  fake.state.full = false;

  const deaf = await s.open(`${c.at}/agents/${nora}`, { as: ada });
  await deaf.getByRole('button', { name: 'Appeler Nora' }).click();
  await deaf.getByText(/Le micro n’est pas ouvert/).waitFor();
  await deaf.getByRole('button', { name: 'Dicter' }).click();
  await deaf.getByText(/Le micro n’est pas ouvert/).waitFor();
  expect(await deaf.getByRole('button', { name: 'Dicter' }).isEnabled()).toBe(true);
});

test('9. what is dictated joins what is written, and nothing leaves by itself', async () => {
  const box = page.getByRole('textbox', { name: 'Écrire à Nora' });
  await box.fill('Bonjour,');
  await page.getByRole('button', { name: 'Dicter' }).click();
  await page.getByRole('group', { name: 'Dictée en cours' }).waitFor();
  await page.waitForTimeout(900);
  await shot(page, 'dictating');
  await page.getByRole('button', { name: 'Terminer la dictée' }).click();
  await until(async () => /^Bonjour, heard \d+ bytes$/.test(await box.inputValue()));
  await page.getByRole('button', { name: 'Dicter' }).click();
  await page.getByRole('button', { name: 'Annuler la dictée' }).click();
  expect(await box.inputValue()).toMatch(/bytes$/);
  await box.fill('');
});

test('10. on a phone, in the dark, in English, from a first call', async () => {
  const bob = await s.world.person('bob');
  await s.world.join(c.api, ada, bob, 'member');
  const phone = await s.open(`${c.at}/agents/${nora}`, {
    as: bob,
    size: PHONE,
    theme: 'dark',
    lang: 'en',
    mic: true,
  });
  await phone.getByRole('button', { name: 'Call Nora' }).click();
  await until(async () => line().heard > 0 && line().notes.length === 0);
  await phone.waitForURL(/talk=[0-9a-f-]{36}/);
  fake.exchange('Good morning', 'Good morning Bob. Two things wait for you today.');
  await bar(phone).getByText('Two things wait').waitFor();
  await phone.getByRole('log').getByText('Good morning Bob').waitFor();
  await shot(phone, 'phone');
  expect(
    await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
  // The page goes away: so does the call.
  await phone.close();
  await until(async () => line().notes.includes('closed'));
});
