import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let page: Page;
let phone: Page;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string, height = 1000) => {
  if (!shots) return;
  const size = p.viewportSize()!;
  await p.setViewportSize({ ...size, height });
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${shots}/${name}.png` });
  await p.setViewportSize(size);
};
async function fits(p: Page) {
  for (const width of [DESK.width, 1024, PHONE.width]) {
    await p.setViewportSize({ width, height: 850 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0);
  }
  await p.setViewportSize(DESK);
}
const records = async () => {
  const model = (await ada.get(`${c.api}/models`)).body[0].id;
  return (await ada.post(`${c.api}/records/list`, { model, where: [] })).body;
};

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  c = await s.company(ada);
  await s.world.machine(ada);
  [page, phone] = await Promise.all([
    s.open(`${c.at}/diagram?view=how`, { as: ada }),
    s.open(`${c.at}/diagram?view=how`, { as: ada, size: PHONE, theme: 'dark' }),
  ]);
}, 90_000);
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('8. an example is written, the loop works to its end, and nothing leaves', async () => {
  const before = JSON.stringify(await records());
  const sent = s.world.sent.length;
  const { attributions } = (await ada.get(`${c.api}/work`)).body;
  const first = attributions.find((a: { definition: { wake: { facts: string[] } } }) =>
    a.definition.wake.facts.includes('message'),
  );
  await page.goto(`${s.world.url}${c.at}/diagram/${first.id}`);
  await page.getByRole('button', { name: 'Essayer à blanc' }).focus();
  await page.keyboard.press('Enter');
  const box = page.getByRole('dialog');
  await box.getByLabel('De la part de').waitFor();
  await shot(page, 'try');
  await fits(page);
  await box.getByLabel('De la part de').fill('Lina <lina@example.org>');
  await box.getByLabel(/Objet/).fill('Une table ronde');
  await box.getByLabel(/^Message/).fill('Faites-vous des tables rondes ?');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.waitForURL('**/cases/*');
  await page.getByText('Essai à blanc.').waitFor();
  await page.getByText('Écrirait dans la base').waitFor();
  await page.getByText(/^Ferait\s:/).waitFor();
  await page.getByText('avec votre accord').waitFor();
  await page.getByRole('button', { name: 'Refaire l’essai' }).waitFor();
  await shot(page, 'trial', 1500);
  await fits(page);
  await phone.goto(page.url());
  await phone.getByText(/^Ferait\s:/).waitFor();
  await shot(phone, 'trial-phone', 2200);

  expect(JSON.stringify(await records())).toBe(before);
  expect(s.world.sent.length).toBe(sent);
  expect((await ada.get(`${c.api}/requests?state=open`)).body).toEqual([]);
  expect((await ada.get(`${c.api}/cases`)).body).toEqual([]);

  const old = page.url();
  await page.getByRole('button', { name: 'Refaire l’essai' }).click();
  await page.waitForURL((at) => String(at) !== old);
  await page.getByText(/^Ferait\s:/).waitFor();
  await page.getByRole('link', { name: 'La règle essayée' }).click();
  await page.getByRole('button', { name: 'Essayer à blanc' }).click();
  await page.getByText('Essais précédents').waitFor();
  await box
    .getByRole('link', { name: /Une table ronde/ })
    .nth(1)
    .waitFor();
  await shot(page, 'before');
});
