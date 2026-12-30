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

test('every page is two gestures away at most, on a computer and on a phone', async () => {
  const eve = await s.world.person('eve', 'fr');
  const c = await s.company(eve);
  // The chart is there as soon as there is a team.
  await eve.post(`${c.api}/teams`, { definition: { name: 'Accueil' } });
  /** A place, then what is named in its own bar. */
  const places: [place: string, name?: string, at?: string][] = [
    ['Aujourd’hui'],
    ['Discussions'],
    ['Applications'],
    ['Entreprise'],
    ['Entreprise', 'Dossiers', 'cases'],
    ['Entreprise', 'Personnes et agents', 'teams'],
    ['Entreprise', 'Organigramme', 'diagram'],
    ['Entreprise', 'Fichiers', 'files'],
    ['Administration'],
    ['Administration', 'Connexions', 'connections'],
  ];
  for (const size of [undefined, PHONE]) {
    const page = await s.open(`${c.at}/today`, { as: eve, ...(size && { size }) });
    const first = page.locator(size ? '#dock' : '#side');
    for (const [place, name, at] of places) {
      const link = first.getByRole('link', {
        exact: !size,
        name: size ? place.slice(0, 5) : place,
      });
      await link.click();
      await expect.poll(() => link.getAttribute('aria-current')).toBe('page');
      if (name) {
        // Back to the beginning of the place, where a phone shows its bar.
        const inside = page.locator('#second').getByRole('link', { name, exact: true });
        if (!(await inside.isVisible())) await link.click();
        await inside.click();
        await page.waitForURL(`**/${at}**`);
      }
    }
    if (shots) await page.screenshot({ path: `${shots}/${size ? 'dock' : 'side'}.png` });
  }
});
