import { randomUUID } from 'node:crypto';
import type { Field } from '@kete/base';
import { fits as kept, SHAPES as KEPT } from '@kete/views';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fits, SHAPES } from '../src/features/views/fits.ts';
import { content, day } from './content.ts';
import { createStage, gesture, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let anne: Person;
let bruno: Person;
let api: string;
let at: string;
let c: Awaited<ReturnType<typeof content>>;
let agent: string;
beforeAll(async () => {
  s = await createStage();
  [anne, bruno] = await Promise.all([s.world.person('anne', 'fr'), s.world.person('bruno', 'fr')]);
  ({ at, api } = await s.company(anne, 'Atelier'));
  await s.world.join(api, anne, bruno, 'member');
  agent = (await anne.get(`${api}/work`)).body.agents[0].id;
  c = await content(s, anne, api, anne.id, agent);
}, 60_000);
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'views');
  const complaints = s.complaints;
  await s.stop();
  expect(complaints).toEqual([]);
});

const show = (name: string) => `${at}/base/${c.posts}?view=${c.views[name]}`;
const create = async (values: object) => {
  const id = randomUUID();
  const { status, body } = await anne.post(`${api}/changes`, {
    ops: [{ kind: 'record.create', id, model: c.posts, values }],
  });
  expect(status, JSON.stringify(body)).toBe(200);
  return id;
};
const read = async (id: string) => (await anne.get(`${api}/records/${id}`)).body;
const column = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
/** The middle of something, once it is on the screen. */
const middle = async (page: Page, what: ReturnType<Page['locator']>) => {
  await what.scrollIntoViewIfNeeded();
  const box = (await what.boundingBox())!;
  return [box.x + box.width / 2, box.y + Math.min(box.height / 2, 40)] as const;
};

describe('the screen and the module agree', () => {
  it('proposes for each part the fields the module accepts', () => {
    const kinds = [
      'text',
      'number',
      'money',
      'date',
      'checkbox',
      'choice',
      'link',
      'who',
      'file',
    ] as const;
    const fields = kinds.flatMap((kind) =>
      [{}, { multiple: true }, { long: true }].map(
        (more) => ({ kind, key: 'x', label: 'x', options: ['a'], ...more }) as unknown as Field,
      ),
    );
    for (const f of fields) {
      for (const part of ['by', 'date', 'cover', 'part'] as const)
        expect(fits[part](f), `${part} ${JSON.stringify(f)}`).toBe(kept[part](f));
      for (const of of ['sum', 'average', 'min', 'max'] as const)
        expect(fits.measure(f, of)).toBe(kept.measure(f, of));
    }
    expect(SHAPES.map(([shape]) => shape)).toEqual([...KEPT]);
  });
});

describe('views', () => {
  it('1. is made, filtered, saved and shared by its address; a private one is only mine', async () => {
    const page = await s.open(`${at}/base/${c.posts}`, { as: anne });
    await page.getByRole('button', { name: 'Filtrer' }).click();
    await page.getByRole('button', { name: 'Ajouter une condition' }).click();
    const group = page.getByRole('group', { name: 'Filtrer' });
    await group.getByRole('combobox', { name: 'Champ' }).selectOption({ label: 'Étape' });
    await group.getByRole('button', { name: 'Relecture' }).click();
    await expect.poll(() => page.locator('tbody tr').count()).toBe(6);
    await page.getByRole('button', { name: 'Garder comme nouvelle vue' }).click();
    await page.getByLabel('Nom', { exact: true }).fill('Pour moi');
    await page.getByRole('button', { name: 'Moi seul' }).click();
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await page.waitForURL(/view=/);
    const link = page.getByRole('link', { name: 'Pour moi' });
    expect(await link.getAttribute('aria-current')).toBe('page');
    const address = page.url().replace(s.world.url, '');

    const again = await s.open(address, { as: anne });
    await expect.poll(() => again.locator('tbody tr').count()).toBe(6);
    const other = await s.open(address, { as: bruno });
    await other.getByText('Cette vue n’existe plus, ou elle est privée.').waitFor();

    // Changed, then left as it was.
    await again.getByRole('button', { name: /^\d+ filtre/ }).click();
    await again.getByRole('button', { name: 'Ajouter une condition' }).click();
    await again.getByText('Cette vue a changé.').waitFor();
    await again.getByRole('button', { name: 'Annuler' }).click();
    await again.getByText('Cette vue a changé.').waitFor({ state: 'detached' });
    await gesture(again, 'Réglages de la vue');
    await again.getByRole('button', { name: 'Supprimer' }).click();
    await again.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
    await again.getByRole('link', { name: 'Pour moi' }).waitFor({ state: 'detached' });
    s.complaints.splice(0);
  });

  it('1. another member uses a shared view and keeps changes as their own', async () => {
    const page = await s.open(show('À relire'), { as: bruno });
    await page.getByRole('button', { name: /^\d+ filtre/ }).click();
    await page.getByRole('button', { name: 'Ajouter une condition' }).click();
    await page.getByText('Cette vue a changé.').waitFor();
    expect(await page.getByRole('button', { name: 'Enregistrer', exact: true }).count()).toBe(0);
    await page.getByRole('button', { name: 'Garder comme nouvelle vue' }).waitFor();
  });

  it('2. every shape shows the same records', async () => {
    const all = (await anne.post(`${api}/records/list`, { model: c.posts, limit: 100 })).body
      .records as { title: string; values: Record<string, string> }[];
    const page = await s.open(show('Par étape'), { as: anne });
    const heads = page.locator('.vw-col .num');
    await heads.first().waitFor();
    const sum = (await heads.allTextContents()).reduce((n, x) => n + Number(x), 0);
    expect(sum).toBe(all.length);
    await expect.poll(() => page.locator('.vw-card').count()).toBe(all.length);

    await page.getByRole('link', { name: 'Visuels' }).click();
    await expect.poll(() => page.locator('.vw-card').count()).toBe(all.length);
    await expect
      .poll(() => page.locator('.vw-card img').evaluateAll((all) => all.length))
      .toBe(all.filter((r) => r.values.visuel).length);

    await page.getByRole('link', { name: 'Calendrier' }).click();
    const month = all.filter((r) => r.values.jour?.startsWith(day(1).slice(0, 7)));
    await expect.poll(() => page.locator('.vw-day:not(.out) .vw-ev').count()).toBe(month.length);

    await page.getByRole('link', { name: 'Budget engagé' }).click();
    const cents = all.reduce(
      (n, r) =>
        n + Math.round(Number((r.values.budget as unknown as { amount: string }).amount) * 100),
      0,
    );
    const said = await page.locator('.vw-fig').textContent();
    expect(said!.replace(/[^\d,]/g, '')).toContain((cents / 100).toFixed(2).replace('.', ','));

    // A bar opens what is behind it, and the way back.
    await page.getByRole('link', { name: 'Par canal' }).click();
    const blog = all.filter((r) => r.values.canal === 'Blog').length;
    await page.locator('.vw-lie button').filter({ hasText: 'Blog' }).click();
    await expect.poll(() => page.locator('tbody tr').count()).toBe(blog);
    expect(page.url()).toContain('part=Blog');
    await page.getByRole('button', { name: 'Revenir au graphique' }).click();
    await page.locator('.vw-lie').waitFor();
  });

  it('3. moves by the mouse and by the menu, and takes it back', async () => {
    const id = await create({ title: 'À déplacer', etape: 'Idée' });
    const page = await s.open(show('Par étape'), { as: anne });
    const card = page.locator('.vw-card', { hasText: 'À déplacer' });
    await card.waitFor();
    await page.mouse.move(...(await middle(page, card)));
    await page.mouse.down();
    const [x, y] = await middle(page, column(page, 'Rédaction'));
    await page.mouse.move(x, y, { steps: 6 });
    await page.mouse.up();
    await column(page, 'Rédaction').getByText('À déplacer').waitFor();
    await expect.poll(async () => (await read(id)).values.etape).toBe('Rédaction');
    await page.getByRole('button', { name: 'Annuler' }).click();
    await column(page, 'Idée').getByText('À déplacer').waitFor();
    expect((await read(id)).values.etape).toBe('Idée');

    // The browser's own menu: the keyboard and a screen reader know it.
    await page.getByRole('combobox', { name: /À déplacer/ }).selectOption({ label: 'Publié' });
    await expect.poll(async () => (await read(id)).values.etape).toBe('Publié');
    const history = (await anne.get(`${api}/changes?record=${id}`)).body.changes;
    expect(history.length).toBeGreaterThanOrEqual(3);
  });

  it('3. moves by the finger, held; a short one scrolls', async () => {
    const id = await create({ title: 'Au doigt', etape: 'Idée' });
    const page = await s.open(show('Par étape'), { as: anne, size: PHONE });
    const card = page.locator('.vw-card', { hasText: 'Au doigt' });
    const [x, y] = await middle(page, card);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', to?: [number, number]) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: to ? [{ x: to[0], y: to[1] }] : [],
      });
    await touch('touchStart', [x, y]);
    await page.waitForTimeout(450);
    await page.locator('.vw-ghost').waitFor();
    const next = column(page, 'Rédaction');
    // Held near the edge, the columns come.
    await touch('touchMove', [PHONE.width - 12, y]);
    await expect
      .poll(async () => (await next.boundingBox())!.x, { timeout: 8000 })
      .toBeLessThan(150);
    const box = (await next.boundingBox())!;
    await touch('touchMove', [Math.max(box.x + 60, 80), y]);
    await touch('touchEnd');
    await expect.poll(async () => (await read(id)).values.etape).not.toBe('Idée');
  });

  it('3. the calendar changes the day', async () => {
    const id = await create({ title: 'Jour à changer', jour: day(10) });
    const page = await s.open(show('Calendrier'), { as: anne });
    await page.getByLabel(/Jour à changer/).fill(day(12));
    await expect.poll(async () => (await read(id)).values.jour).toBe(day(12));
    const event = page.locator(`[data-drop="${day(12)}"] .vw-ev`, { hasText: 'Jour à changer' });
    await event.waitFor();
    // Far from the edges, where holding it would scroll.
    await event.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await page.mouse.move(...(await middle(page, event)));
    await page.mouse.down();
    const box = (await page.locator(`[data-drop="${day(18)}"]`).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 30, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await read(id)).values.jour).toBe(day(18));
  });

  it('3. moved twice in a row, it is where one left it', async () => {
    const id = await create({ title: 'Deux fois', jour: day(10) });
    const page = await s.open(show('Calendrier'), { as: anne });
    const pick = page.getByLabel(/Deux fois/);
    await pick.waitFor();
    // Written at once, and read again late: the second gesture comes in between.
    await page.route('**/records/**', async (route) => {
      await new Promise((r) => setTimeout(r, 800));
      await route.continue().catch(() => {});
    });
    await pick.fill(day(12));
    await expect.poll(async () => (await read(id)).values.jour).toBe(day(12));
    await pick.fill(day(18));
    await page
      .locator(`[data-drop="${day(18)}"]`)
      .getByText('Deux fois')
      .waitFor();
    await expect.poll(async () => (await read(id)).values.jour).toBe(day(18));
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  it('3. taken in hand while it is written, let go after, it moves', async () => {
    const id = await create({ title: 'En main', jour: day(10) });
    const page = await s.open(show('Calendrier'), { as: anne });
    const pick = page.getByLabel(/En main/);
    await pick.waitFor();
    let written = () => {};
    const held = new Promise<void>((ok) => (written = ok));
    await page.route('**/changes', async (route) => {
      const response = await route.fetch();
      await held;
      await route.fulfill({ response });
    });
    await pick.fill(day(12));
    const event = page.locator(`[data-drop="${day(12)}"] .vw-ev`, { hasText: 'En main' });
    await event.waitFor();
    await event.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await page.mouse.move(...(await middle(page, event)));
    await page.mouse.down();
    written();
    await page.getByText('Déplacé').first().waitFor();
    await page.waitForTimeout(500);
    const box = (await page.locator(`[data-drop="${day(18)}"]`).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 30, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await read(id)).values.jour).toBe(day(18));
  });

  it('3. what another changed meanwhile is never overwritten', async () => {
    const id = await create({ title: 'À deux', etape: 'Idée' });
    const page = await s.open(show('Par étape'), { as: anne });
    let once = false;
    await page.route('**/changes', async (route) => {
      if (once) return route.continue();
      once = true;
      await bruno.post(`${api}/changes`, {
        ops: [{ kind: 'record.update', record: id, values: { etape: 'Publié' } }],
      });
      await route.continue();
    });
    await page.getByRole('combobox', { name: /À deux/ }).selectOption({ label: 'Rédaction' });
    await column(page, 'Publié').getByText('À deux').waitFor();
    expect((await read(id)).values.etape).toBe('Publié');
    s.complaints.splice(0);
  });

  it('5. a view whose field is gone says so and still opens', async () => {
    const model = randomUUID();
    const fields = [
      { kind: 'text', key: 'title', label: 'Nom' },
      { kind: 'choice', key: 'etat', label: 'État', options: ['a', 'b'] },
    ];
    await anne.post(`${api}/changes`, {
      ops: [
        { kind: 'model.create', id: model, name: 'Essais', fields },
        { kind: 'record.create', model, values: { title: 'Toujours là', etat: 'a' } },
      ],
    });
    const view = (
      await anne.post(`${api}/views`, {
        view: { name: 'États', model, shape: 'columns', by: 'etat' },
      })
    ).body.id;
    const gone = await anne.post(`${api}/changes`, {
      ops: [
        {
          kind: 'model.update',
          model,
          fields: [fields[0]],
        },
      ],
    });
    expect(gone.status, JSON.stringify(gone.body)).toBe(200);
    const page = await s.open(`${at}/base/${model}?view=${view}`, { as: anne });
    await page.getByText('Un champ dont cette vue avait besoin n’est plus là.').waitFor();
    await page.getByRole('button', { name: 'Toujours là' }).waitFor();
  });

  it('7. a record takes a picture and someone', async () => {
    const page = await s.open(`${at}/base/${c.posts}`, { as: anne });
    await page.getByRole('button', { name: 'Fiche', exact: true }).click();
    const form = page.getByRole('dialog');
    await form.getByRole('textbox', { name: 'Titre' }).fill('Avec image');
    await form.getByLabel('Fait par').selectOption(agent);
    await form.locator('input[type=file]').setInputFiles({
      name: 'dessin.png',
      mimeType: 'image/png',
      buffer: await page.screenshot(),
    });
    await form.getByRole('button', { name: 'Retirer dessin.png' }).waitFor();
    await form.getByRole('button', { name: /^(Ajouter|Enregistrer|Créer)/ }).click();
    await form.waitFor({ state: 'detached' });
    await page.getByRole('complementary').getByAltText('dessin.png').first().waitFor();
    await page.goto(s.world.url + show('Visuels'));
    const image = page.locator('.vw-card', { hasText: 'Avec image' }).locator('img');
    await expect
      .poll(() => image.evaluate((e) => (e as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
  });

  it('8. a board gathers views, is arranged, and follows without a reload', async () => {
    const page = await s.open(`${at}/administration?show=tables`, { as: anne });
    await page.getByRole('button', { name: 'Nouveau tableau de bord' }).click();
    await page.getByLabel('Nom', { exact: true }).fill('Essai');
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await page.waitForURL('**/boards/*');
    const board = page.getByRole('region', { name: 'Essai' });
    for (const name of ['Budget engagé', 'Par étape']) {
      await board.getByRole('button', { name: 'Ajouter une vue' }).click();
      await page.getByRole('dialog').getByRole('button', { name }).click();
      await board.getByRole('heading', { name }).waitFor();
    }
    await board.getByRole('button', { name: 'Avancer' }).last().click();
    await expect
      .poll(() => board.getByRole('heading', { level: 3 }).first().textContent())
      .toBe('Par étape');
    await board.getByRole('button', { name: 'Terminé' }).click();
    const figure = board.locator('.vw-fig');
    const before = await figure.textContent();
    await create({ title: 'Une de plus', budget: '1000.00', etape: 'Idée' });
    await expect.poll(() => figure.textContent()).not.toBe(before);
    await board.getByText('Une de plus').waitFor();
  });

  it('8. a team has its own board on its page', async () => {
    const team = (
      await anne.post(`${api}/teams`, {
        definition: { name: 'Contenu', purpose: '', members: [{ kind: 'agent', id: agent }] },
      })
    ).body.id;
    const page = await s.open(`${at}/teams/${team}?show=about`, { as: anne });
    await page.getByRole('button', { name: 'Nouveau tableau de bord' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
    const board = page.getByRole('region', { name: 'Contenu' });
    await board.getByRole('button', { name: 'Ajouter une vue' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Budget par mois' }).click();
    await board.locator('.vw-chart').waitFor();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/team.png` });
  });

  it('10. a thousand records open in less than a second, and only a part is sent', async () => {
    const model = randomUUID();
    await anne.post(`${api}/changes`, {
      ops: [
        {
          kind: 'model.create',
          id: model,
          name: 'Beaucoup',
          fields: [
            { kind: 'text', key: 'title', label: 'Nom' },
            { kind: 'choice', key: 'etat', label: 'État', options: ['a', 'b', 'c', 'd'] },
          ],
        },
      ],
    });
    for (let from = 0; from < 1000; from += 100)
      expect(
        (
          await anne.post(`${api}/changes`, {
            ops: Array.from({ length: 100 }, (_, i) => ({
              kind: 'record.create',
              model,
              values: { title: `Fiche ${from + i}`, etat: 'abcd'[(from + i) % 4] },
            })),
          })
        ).status,
      ).toBe(200);
    await anne.post(`${api}/views`, {
      view: { name: 'Beaucoup par état', model, shape: 'columns', by: 'etat' },
    });
    const page = await s.open(`${at}/base/${model}`, { as: anne });
    await page.locator('tbody tr').first().waitFor();
    const began = Date.now();
    await page.getByRole('link', { name: 'Beaucoup par état' }).click();
    await expect.poll(() => page.locator('.vw-card').count(), { interval: 20 }).toBe(100);
    expect(Date.now() - began).toBeLessThan(1000);
    expect(await page.locator('.vw-col .num').allTextContents()).toEqual(Array(4).fill('250'));
  });
});
