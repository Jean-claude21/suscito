import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { until } from '../../server/test/world.ts';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let nora: string;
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
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(over).toBeLessThanOrEqual(0);
  }
  await p.setViewportSize(DESK);
}
const propose = (lesson: string, more: object = {}) =>
  `USE propose_lesson ${JSON.stringify({ lesson, because: 'Ada l’a demandé dans cette discussion.', ...more })}`;
const kept = async () => (await ada.get(`${c.api}/lessons`)).body as { id: string; text: string }[];

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  c = await s.company(ada);
  await s.world.machine(ada);
  nora = (await ada.get(`${c.api}/work`)).body.agents[0].id;
}, 90_000);
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('10. an agent proposes in the talk; one corrects the sentence and keeps it', async () => {
  const { id } = (
    await ada.post(`${c.api}/talks`, {
      with: [{ kind: 'agent', id: nora }],
      text: propose('Tutoyer les clients qui tutoient.'),
    })
  ).body;
  const page = await s.open(`${c.at}/agents/${nora}?talk=${id}`, { as: ada });
  const card = page.getByRole('article', { name: 'Retenir ceci ?' });
  const said = card.getByRole('textbox', { name: 'À retenir' });
  await said.waitFor();
  await shot(page, 'asked');
  await fits(page);
  await said.fill('Tutoyer les clients qui nous tutoient.');
  await page.keyboard.press('Tab');
  await card.getByRole('button', { name: 'Retenir', exact: true }).focus();
  await page.keyboard.press('Enter');
  await until(async () => (await kept()).length === 1);

  // On the page of the agent, with where it comes from.
  await page.getByRole('complementary').getByRole('button', { name: 'Nora' }).click();
  await page.getByRole('button', { name: /Tutoyer les clients qui nous tutoient/ }).click();
  const box = page.getByRole('dialog', { name: 'À retenir' });
  await box.getByText(/Ada l’a demandé/).waitFor();
  await box.getByText(/Accepté par ada/).waitFor();
  expect(await box.getByRole('link').getAttribute('href')).toContain(id);
  await shot(page, 'one');
  await box.getByRole('button', { name: 'Tous les agents' }).click();
  await box.getByRole('button', { name: 'Enregistrer' }).click();
  await box.waitFor({ state: 'detached' });
  expect((await kept())[0]).toMatchObject({ agent: null });
});

test('4 and 5. all of it is read in one place, written, replaced and forgotten', async () => {
  const page = await s.open(`${c.at}/company`, { as: ada });
  await page.locator('#second').getByRole('link', { name: 'Mémoire' }).click();
  await page.getByRole('button', { name: /Tutoyer les clients/ }).waitFor();
  await page.getByRole('button', { name: 'Écrire quelque chose à retenir' }).first().click();
  const box = page.getByRole('dialog');
  await box.getByRole('textbox').fill('Nos rendez-vous durent 45 minutes.');
  await box.getByRole('button', { name: 'Retenir', exact: true }).click();
  await page.getByRole('button', { name: /45 minutes/ }).waitFor();

  // Something new about it: the old one is shown beside.
  const [old] = (await kept()).filter((l) => l.text.includes('45'));
  await ada.post(`${c.api}/talks`, {
    with: [{ kind: 'agent', id: nora }],
    text: propose('Nos rendez-vous durent 30 minutes.', { instead_of: old!.id.slice(0, 8) }),
  });
  const phone = await s.open(`${c.at}/today`, { as: ada, size: PHONE, theme: 'dark' });
  await phone.getByRole('article', { name: /Corriger ce qui était retenu/ }).waitFor();
  await phone.getByText('Nos rendez-vous durent 45 minutes.').waitFor();
  await shot(phone, 'instead-phone');
  await phone.getByRole('button', { name: 'Retenir', exact: true }).click();
  // On the other screen, by itself.
  await page.getByRole('button', { name: /30 minutes/ }).waitFor();
  expect(await page.getByRole('button', { name: /45 minutes/ }).count()).toBe(0);
  await shot(page, 'memory');
  await fits(page);
  await page.getByRole('button', { name: /30 minutes/ }).click();
  await box.getByRole('button', { name: 'Oublier' }).click();
  await until(async () => (await kept()).length === 1);

  // Who does not manage reads, and changes nothing.
  const bob = await s.world.person('bob');
  await s.world.join(c.api, ada, bob, 'member');
  const his = await s.open(`${c.at}/memory`, { as: bob });
  await his.getByRole('button', { name: /Tutoyer les clients/ }).click();
  await his
    .getByRole('dialog')
    .getByText(/Accepté par ada/)
    .waitFor();
  expect(await his.getByRole('dialog').getByRole('textbox').count()).toBe(0);
  // Said in a talk he is not in.
  expect(await his.getByText(/Ada l’a demandé/).count()).toBe(0);
  expect((await bob.post(`${c.api}/lessons`, { text: 'x', agent: null })).status).toBe(403);
});
