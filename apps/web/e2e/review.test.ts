import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { until } from '../../server/test/world.ts';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let nora: { id: string; definition: { name: string } };
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string, height = 1000) => {
  if (!shots) return;
  const size = p.viewportSize()!;
  await p.setViewportSize({ ...size, height });
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${shots}/${name}.png` });
  await p.setViewportSize(size);
};
const read = async () =>
  (await ada.get(`${c.api}/review?days=7&agent=${nora.id}`)).body[0] as
    { passes: number; tokens: number; counted: number } | undefined;

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  c = await s.company(ada);
  await s.world.machine(ada);
  [nora] = (await ada.get(`${c.api}/work`)).body.agents;
}, 90_000);
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('7. how an agent does is read on its page, then beside the others', async () => {
  const say = (text: string) =>
    ada.post(`${c.api}/talks`, { with: [{ kind: 'agent', id: nora.id }], text });
  const page = await s.open(`${c.at}/agents/${nora.id}`, { as: ada });
  await page.getByText('Attributions').first().waitFor();
  // Before it has worked, there is nothing to say.
  expect(await page.getByRole('heading', { name: 'Bilan' }).count()).toBe(0);
  await say('Bonjour');
  await until(async () => (await read())?.passes === 1);
  // Beside a conversation, the agent is one gesture away.
  await page.goto(`${s.world.url}${c.at}/agents/${nora.id}`);
  await page.getByRole('complementary').getByRole('button', { name: 'Nora' }).click();
  await page.getByRole('button', { name: /^Voir le bilan.*1 passage,/ }).waitFor();
  // What follows comes by itself, on the open page.
  await say('Encore');
  await until(async () => (await read())?.passes === 2);
  // The program of the trial says what it consumed.
  expect(await read()).toMatchObject({ tokens: 2400, counted: 2 });
  const line = page.getByRole('button', { name: /^Voir le bilan.*2 passages/ });
  await line.waitFor();
  await shot(page, 'panel');
  await line.focus();
  await page.keyboard.press('Enter');
  const box = page.getByRole('dialog', { name: `Bilan de ${nora.definition.name}` });
  await box.getByRole('figure', { name: 'Jour par jour' }).waitFor();
  await box.getByText(/2,4\s?k/).waitFor();
  await shot(page, 'review');
  await box.getByRole('button', { name: '90 jours' }).click();
  await box.getByRole('figure', { name: 'Jour par jour' }).waitFor();
  await page.keyboard.press('Escape');
  await box.waitFor({ state: 'detached' });

  await page.goto(`${s.world.url}${c.at}/administration`);
  await page.getByRole('button', { name: 'Agents', exact: true }).click();
  const table = page.getByRole('region', { name: /Comment travaillent/ });
  await table.getByRole('button', { name: nora.definition.name }).waitFor();
  await shot(page, 'all');
  for (const width of [DESK.width, 1024, PHONE.width]) {
    await page.setViewportSize({ width, height: 850 });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(over).toBeLessThanOrEqual(0);
  }

  const phone = await s.open(`${c.at}/administration`, { as: ada, size: PHONE, theme: 'dark' });
  await phone.getByRole('button', { name: 'Agents', exact: true }).click();
  await phone.getByRole('button', { name: nora.definition.name }).click();
  await phone.getByRole('figure', { name: 'Jour par jour' }).waitFor();
  await shot(phone, 'review-phone', 1200);
});
