import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { firm, fits, shot } from './firm.ts';
import { createStage, gesture, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let bea: Person;
let f: Awaited<ReturnType<typeof firm>>;
let list: string;
let figures: string;
let page: Page;
const model = randomUUID();
const many = randomUUID();
const STEPS = ['À prévoir', 'Planifié', 'En cours', 'Terminé'];
/** So many days from today, here. */
const ahead = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString('sv');
};
/** Twelve records whose numbers are known. */
const ROWS = Array.from({ length: 12 }, (_, i) => ({
  title: `Visite ${String.fromCharCode(65 + ((i * 5) % 12))}`,
  // 6 to plan, 4 planned, 2 under way, none done.
  step: STEPS[i < 6 ? 0 : i < 10 ? 1 : 2],
  // One in three is hers.
  ...(i % 3 ? {} : { who: '' }),
  day: ahead(i * 2 - 3),
  price: `${100 + i}.50`,
  place: i % 2 ? 'Nord' : 'Sud',
}));
const lines = (p: Page) => p.locator('.vw-lines > li');
const chip = (p: Page, name: string | RegExp) =>
  p.getByRole('group', { name: /Filtres d’un geste|One-tap/ }).getByRole('button', { name });
const chips = async (p: Page) =>
  (await p.locator('.sift button').allTextContents()).map((x) => x.trim());
const firsts = async (p: Page) => (await p.locator('tbody tr td:first-child').allTextContents())[0];
const heads = (p: Page) => p.locator('thead th').allTextContents();

beforeAll(async () => {
  if (process.env.SHOTS) await mkdir(process.env.SHOTS, { recursive: true });
  s = await createStage();
  [ada, bea] = await Promise.all([s.world.person('Ada', 'fr'), s.world.person('Bea', 'fr')]);
  f = await firm(s, ada, ['projects']);
  await s.world.join(f.api, ada, bea, 'member');
  const make = async (ops: object[]) => {
    const { status, body } = await ada.post(`${f.api}/changes`, { ops });
    expect(status, JSON.stringify(body)).toBe(200);
  };
  const step = { kind: 'choice', key: 'step', label: 'Étape', options: STEPS, step: true };
  await make([
    {
      kind: 'model.create',
      id: model,
      name: 'Visites',
      fields: [
        { kind: 'text', key: 'title', label: 'Nom' },
        step,
        { kind: 'who', key: 'who', label: 'Suivie par' },
        { kind: 'date', key: 'day', label: 'Jour' },
        { kind: 'money', key: 'price', label: 'Prix', currency: 'EUR' },
        { kind: 'text', key: 'place', label: 'Lieu' },
      ],
    },
    {
      kind: 'model.create',
      id: many,
      name: 'Beaucoup',
      fields: [{ kind: 'text', key: 'title', label: 'Nom' }, step],
    },
    ...ROWS.map((r) => ({
      kind: 'record.create',
      model,
      values: { ...r, ...('who' in r && { who: ada.id }) },
    })),
  ]);
  const add = async (aim: string, name: string, on = model) => {
    const { status, body } = await ada.post(`${f.api}/apps/${f.apps.projects}/change`, {
      do: 'page.add',
      aim,
      name,
      model: on,
    });
    expect(status, JSON.stringify(body)).toBe(200);
    return `${f.at}/apps/${f.apps.projects}/${body.page}`;
  };
  list = await add('list', 'Visites');
  figures = await add('results', 'Chiffres');
  page = await s.open(list, { as: ada });
}, 90_000);
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'left');
  await s.stop();
  expect(s.complaints).toEqual([]);
});

describe('lists', () => {
  it('1, 2. the steps with their numbers, what is mine and what comes; nothing empty', async () => {
    await expect
      .poll(() => chips(page))
      .toEqual([
        'Tout 12',
        'À prévoir 6',
        'Planifié 4',
        'En cours 2',
        'À moi 4',
        expect.any(String),
      ]);
    // From today to seven days ahead: 1, 3, 5 and 7.
    expect((await chips(page)).at(-1)).toBe('Sept prochains jours 4');
    await shot(page, 'list');
    await fits(page);
    await chip(page, /Planifié/).click();
    await expect.poll(() => lines(page).count()).toBe(4);
    await page.getByText('4 fiches', { exact: false }).first().waitFor();
    // Someone who holds none is not offered « mine ».
    const hers = await s.open(list, { as: bea });
    await chip(hers, /Tout/).waitFor();
    expect(await chip(hers, /À moi/).count()).toBe(0);
    await hers.context().close();
    // A table without steps, people or dates has nothing to propose.
    const other = await s.open(`${f.at}/apps/${f.apps.projects}`, { as: ada });
    await other.locator('#second').getByRole('link', { name: 'Projets', exact: true }).click();
    await other.getByRole('searchbox').waitFor();
    expect(await other.locator('.sift').count()).toBe(0);
    await other.context().close();
  });

  it('3. together, each tells the other; the address says it all', async () => {
    await chip(page, /À moi/).click();
    await expect.poll(() => lines(page).count()).toBe(2);
    await expect
      .poll(() => chips(page))
      .toEqual(['Tout 4', 'À prévoir 2', 'Planifié 2', 'À moi 2']);
    await shot(page, 'both');
    await page.reload();
    await expect.poll(() => lines(page).count()).toBe(2);
    expect(await chip(page, /À moi/).getAttribute('aria-pressed')).toBe('true');
    await chip(page, /Tout/).click();
    await expect.poll(() => lines(page).count()).toBe(4);
    // A second gesture lets go.
    await chip(page, /À moi/).click();
    await expect.poll(() => lines(page).count()).toBe(12);
    await chip(page, /Sept prochains/).click();
    await expect.poll(() => lines(page).count()).toBe(4);
    const hers = await s.open(page.url().replace(s.world.url, ''), { as: bea });
    await expect.poll(() => lines(hers).count()).toBe(4);
    await hers.context().close();
    // What is searched for is counted too.
    await page.getByRole('searchbox').fill('Visite A');
    await expect.poll(() => chips(page)).toEqual(['À moi 1', 'Sept prochains jours 0']);
    await page.goto(s.world.url + list);
  });

  it('4. a filter is kept on the page for everyone, by who manages it, and taken off', async () => {
    const compose = async (p: Page) => {
      await p.getByRole('button', { name: 'Filtrer', exact: true }).click();
      await p.getByRole('button', { name: 'Ajouter une condition' }).click();
      const group = p.getByRole('group', { name: 'Filtrer', exact: true });
      await group.getByRole('combobox', { name: 'Champ' }).selectOption({ label: 'Lieu' });
      await group.getByRole('textbox').fill('Nord');
      await expect.poll(() => lines(p).count()).toBe(6);
      await p.getByText('Ce filtre n’est pas gardé.').waitFor();
    };
    await compose(page);
    await page.getByRole('button', { name: 'Garder en raccourci' }).click();
    await page.getByRole('dialog').getByLabel('Nom', { exact: true }).fill('Au nord');
    await shot(page, 'keep');
    await fits(page);
    await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
    await chip(page, 'Au nord 6').waitFor();
    expect(await chip(page, 'Au nord 6').getAttribute('aria-pressed')).toBe('true');
    await page.getByText('Ce filtre n’est pas gardé.').waitFor({ state: 'detached' });

    const hers = await s.open(list, { as: bea });
    await chip(hers, /Au nord/).click();
    await expect.poll(() => lines(hers).count()).toBe(6);
    await hers.getByRole('button', { name: /^Autres gestes sur/ }).click();
    await hers.getByRole('menuitem', { name: 'Exporter' }).waitFor();
    expect(await hers.getByRole('menuitem', { name: /Retirer le raccourci/ }).count()).toBe(0);
    await hers.keyboard.press('Escape');
    await chip(hers, /Au nord/).click();
    await compose(hers);
    expect(await hers.getByRole('button', { name: 'Garder en raccourci' }).count()).toBe(0);

    await gesture(page, 'Retirer le raccourci « Au nord »');
    await chip(page, /Au nord/).waitFor({ state: 'detached' });
    await chip(hers, /Au nord/).waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Annuler' }).click();
    await chip(page, /Au nord/).waitFor();
    await hers.context().close();
  });

  it('5, 6. order and columns are one’s own, on any screen, and go back', async () => {
    await page.goto(s.world.url + list);
    await page.getByRole('button', { name: 'Table', exact: true }).click();
    await expect.poll(() => page.locator('tbody tr').count()).toBe(12);
    const began = await firsts(page);
    const head = page.locator('thead').getByRole('button', { name: 'Nom' });
    await head.click();
    await expect.poll(() => firsts(page)).toBe('Visite A');
    expect(await page.getByText(/Cette vue a changé|n’est pas gardé/).count()).toBe(0);
    await head.click();
    await expect.poll(() => firsts(page)).toBe('Visite L');
    await shot(page, 'table');
    await fits(page);

    await gesture(page, 'Trier et arranger pour moi');
    const box = page.getByRole('dialog');
    await box.getByRole('checkbox', { name: 'Étape' }).uncheck();
    await expect.poll(() => heads(page)).toEqual(['Nom', 'Suivie par', 'Jour', 'Prix', 'Lieu']);
    await box.getByRole('button', { name: 'Monter Lieu' }).click();
    await expect.poll(() => heads(page)).toEqual(['Nom', 'Suivie par', 'Jour', 'Lieu', 'Prix']);
    await shot(page, 'mine');
    await fits(page);
    for (const name of ['Suivie par', 'Jour', 'Prix'])
      await box.getByRole('checkbox', { name }).uncheck();
    // One stays, whatever happens.
    expect(await box.getByRole('checkbox', { name: 'Lieu' }).isDisabled()).toBe(true);
    await box.getByRole('button', { name: 'Terminé' }).click();

    const table = `${list}?as=table`;
    const hers = await s.open(table, { as: bea });
    await expect.poll(() => firsts(hers)).toBe(began);
    expect(await heads(hers)).toEqual(['Nom', 'Étape', 'Suivie par', 'Jour', 'Prix', 'Lieu']);
    await hers.context().close();
    const again = await s.open(table, { as: ada });
    await expect.poll(() => heads(again)).toEqual(['Nom', 'Lieu']);
    await expect.poll(() => firsts(again)).toBe('Visite L');
    await gesture(again, 'Trier et arranger pour moi');
    await again.getByRole('dialog').getByRole('button', { name: 'Revenir au départ' }).click();
    await expect.poll(() => firsts(again)).toBe(began);
    // The screen left open follows.
    await expect
      .poll(() => heads(page))
      .toEqual(['Nom', 'Étape', 'Suivie par', 'Jour', 'Prix', 'Lieu']);
    await again.context().close();
  });

  it('7, 8. a figure opens what it counts, and the way back; the foot adds up', async () => {
    await page.goto(s.world.url + figures);
    const board = page.locator('.bview');
    await board.first().waitFor();
    await shot(page, 'figures');
    await board.locator('.vw-fig button').first().click();
    await expect.poll(() => lines(page).count()).toBe(12);
    // From 100.50 to 111.50: 1 272.
    await expect
      .poll(async () => (await page.locator('.lst1-n').textContent())!.replace(/\s/g, ' '))
      .toMatch(/^12 fiches, 1 272,00 €/);
    await shot(page, 'from-figure');
    await page.getByRole('link', { name: 'Revenir à Chiffres' }).click();
    await board.first().waitFor();
    await page.locator('.vw-lie button').filter({ hasText: 'Planifié' }).first().click();
    await expect.poll(() => page.locator('tbody tr').count()).toBe(4);
    await page.getByText('4 fiches', { exact: false }).first().waitFor();
    await shot(page, 'from-bar');
    await page.getByRole('link', { name: 'Revenir à Chiffres' }).click();
    await board.first().waitFor();

    // Two currencies are never added up.
    await ada.post(`${f.api}/changes`, {
      ops: [
        {
          kind: 'record.create',
          model,
          values: { title: 'Ailleurs', price: { amount: '9', currency: 'USD' } },
        },
      ],
    });
    await page.goto(s.world.url + list);
    await expect.poll(() => page.locator('.lst1-n').textContent()).toBe('13 fiches');
    await chip(page, 'Pas rempli 1').click();
    await expect.poll(() => lines(page).count()).toBe(1);
  });

  it('9. a thousand records: numbers and lines in less than a second, a part of them sent', async () => {
    for (let from = 0; from < 1000; from += 100)
      expect(
        (
          await ada.post(`${f.api}/changes`, {
            ops: Array.from({ length: 100 }, (_, i) => ({
              kind: 'record.create',
              model: many,
              values: { title: `Fiche ${from + i}`, step: STEPS[(from + i) % 4] },
            })),
          })
        ).status,
      ).toBe(200);
    await page.goto(`${s.world.url}${f.at}/base/${many}?raw=true`);
    await chip(page, 'Planifié 250').waitFor();
    const began = Date.now();
    await chip(page, /Planifié/).click();
    await page.getByText('250 fiches').waitFor();
    expect(Date.now() - began).toBeLessThan(1000);
    expect(await page.locator('tbody tr').count()).toBe(50);
  }, 60_000);

  it('10. phone, tablet, dark, English, keyboard', async () => {
    const phone = await s.open(list, { as: ada, size: PHONE, theme: 'dark' });
    await chip(phone, /Tout/).waitFor();
    await shot(phone, 'phone');
    await chip(phone, /Sept prochains/).tap();
    await expect.poll(() => lines(phone).count()).toBe(4);
    await shot(phone, 'phone-quick');
    await gesture(phone, 'Trier et arranger pour moi');
    await phone.getByRole('dialog').waitFor();
    await shot(phone, 'phone-mine');
    await phone.context().close();
    const tablet = await s.open(`${list}?as=table`, {
      as: ada,
      size: { width: 1024, height: 768 },
      lang: 'en',
    });
    await chip(tablet, /Mine/).focus();
    await tablet.keyboard.press('Enter');
    await expect.poll(() => tablet.locator('tbody tr').count()).toBe(4);
    await shot(tablet, 'tablet');
    await gesture(tablet, 'Sort and arrange for me');
    await shot(tablet, 'tablet-mine');
    await tablet.context().close();
  });
});
