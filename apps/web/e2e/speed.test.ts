import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, PHONE, type Stage } from './stage.ts';

let s: Stage;
const shots = process.env.SHOTS;
beforeAll(async () => {
  s = await createStage();
});
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('an answer is read while it is written, and stands once when it is over', async () => {
  const ada = await s.world.person('ada', 'fr');
  const c = await s.company(ada);
  await s.world.machine(ada);
  const page = await s.open(`${c.at}/talks/new`, { as: ada });
  await page.getByRole('main').getByRole('button', { name: 'Nora' }).click();
  const said = 'Le devis est prêt : deux tables, quatre chaises et un banc en chêne';
  await page.getByRole('textbox').fill(`SLOW ${said}`);
  await page.getByRole('button', { name: 'Envoyer' }).click();
  const writing = page.locator('.cv-writing');
  await writing.getByText(/^Le devis/).waitFor();
  expect((await writing.textContent())!.length).toBeLessThan(said.length);
  await page.getByText('Nora écrit…').waitFor();
  if (shots) await page.screenshot({ path: `${shots}/writing.png` });
  await page.getByRole('log').getByText(said, { exact: true }).last().waitFor();
  await expect.poll(() => writing.count()).toBe(0);
  expect(await page.getByRole('log').getByText(said, { exact: true }).count()).toBe(1);
});

test('every page is one gesture away, on a computer and on a phone', async () => {
  const eve = await s.world.person('eve', 'fr');
  const c = await s.company(eve);
  const places = {
    'Aujourd’hui': 'today',
    Discussions: 'talks',
    'Tableaux de bord': 'boards',
    Base: 'base',
    Dossiers: 'cases',
    Fichiers: 'files',
    Schéma: 'diagram',
    Équipes: 'teams',
    Connexions: 'connections',
    Administration: 'administration',
  };
  const page = await s.open(`${c.at}/today`, { as: eve });
  const side = page.locator('#side');
  await side.getByRole('navigation', { name: 'Travailler' }).waitFor();
  await side.getByRole('navigation', { name: 'Savoir' }).waitFor();
  for (const [name, at] of Object.entries(places)) {
    await side.getByRole('link', { name, exact: true }).click();
    await page.waitForURL(`**/${at}**`);
  }
  if (shots) await page.screenshot({ path: `${shots}/side.png` });
  await page.setViewportSize({ width: 1360, height: 560 });
  await side.getByRole('link', { name: 'Administration' }).scrollIntoViewIfNeeded();
  if (shots) await page.screenshot({ path: `${shots}/side-short.png` });

  const phone = await s.open(`${c.at}/today`, { as: eve, size: PHONE });
  const dock = phone.locator('#dock');
  for (const [name, at] of Object.entries(places)) {
    const link = dock.getByRole('link', { name, exact: true });
    if (!(await link.count())) await dock.getByRole('button', { name: 'Plus' }).click();
    if (shots && name === 'Dossiers') await phone.screenshot({ path: `${shots}/dock.png` });
    await link.click();
    await phone.waitForURL(`**/${at}**`);
  }
});
