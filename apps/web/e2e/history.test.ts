import { mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { inSpace } from '@kete/core';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { until } from '../../server/test/world.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let claire: Person;
let awa: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let page: Page;
let hers: Page;
let lira: string;
const orders = randomUUID();
const ids = { round: '', bedside: '', beech: '', quote: '' };
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  await p.waitForTimeout(250);
  if (shots) await p.screenshot({ path: `${shots}/${name}.png` });
};
const nothingOver = async (p: Page) =>
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
const day = (shift: number) =>
  new Date(Date.now() + shift * 86_400_000).toLocaleDateString('sv', { timeZone: 'Europe/Paris' });
const write = async (who: Person, ...ops: object[]) => {
  const { body } = await who.post(`${c.api}/changes`, { ops });
  expect(body.error).toBeUndefined();
  return body;
};
const update = (record: string, values: object) => ({ kind: 'record.update', record, values });
/** The agent writes; Claire agreed when its values were said by someone. */
const agent = (record: string, values: object) =>
  inSpace(s.world.db, c.id, async (tx) => {
    const { base } = s.world.engine;
    const change = await base.write(
      tx,
      { level: 'write' },
      { actor: { kind: 'agent', id: lira }, via: 'mcp', ops: [update(record, values) as never] },
    );
    const by = { kind: 'person', id: claire.id } as const;
    if (change.state === 'proposed')
      await base.decide(tx, { level: 'manage' }, change.id, { by, accept: true });
  });
const arrives = async (text: string) => {
  const door = (await claire.post(`${c.api}/door`)).body.url;
  await fetch(door, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ from: 'Lea <lea@example.com>', subject: text, text }),
  });
};
const waiting = async (n: number) =>
  until(async () => {
    const { body } = await awa.get(`${c.api}/requests`);
    return body.length >= n && body;
  });

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  claire = await s.world.person('Claire', 'fr');
  awa = await s.world.person('Awa', 'fr');
  c = await s.company(awa, 'Atelier Morel');
  await s.world.join(c.api, awa, claire, 'admin');
  lira = (await awa.post(`${c.api}/agents`, { definition: { name: 'Lira', role: 'Atelier' } })).body
    .id;
  const text = (key: string, label: string) => ({ kind: 'text', key, label });
  await write(claire, {
    kind: 'model.create',
    id: orders,
    name: 'Commandes',
    fields: [
      text('title', 'Nom'),
      { kind: 'date', key: 'begins', label: 'Début' },
      { kind: 'date', key: 'ends', label: 'Fin promise' },
      { kind: 'number', key: 'least', label: 'Seuil', unit: 'm³' },
      {
        kind: 'choice',
        key: 'state',
        label: 'Étape',
        options: ['Brouillon', 'Envoyé'],
        step: true,
      },
      {
        kind: 'lines',
        key: 'lines',
        label: 'Lignes',
        columns: [text('what', 'Quoi'), { kind: 'number', key: 'n', label: 'Quantité' }],
      },
    ],
    freeze: { field: 'state', at: ['Envoyé'], open: [] },
  });
  const make = async (values: object) =>
    (await write(claire, { kind: 'record.create', model: orders, values })).effects[0].id;
  ids.round = await make({ title: 'Table ronde 140 cm', ends: '2027-01-30' });
  ids.bedside = await make({ title: 'Tables de chevet', begins: '2026-12-21', least: 1 });
  ids.beech = await make({ title: 'Hêtre', least: 1.5 });
  ids.quote = await make({
    title: 'Six chaises de salle',
    lines: [{ what: 'Chaise en hêtre', n: 6 }],
  });
  await s.world.machine(awa);
  page = await s.open(`${c.at}/today`, { as: claire });
  hers = await s.open(`${c.at}/account`, { as: awa });
}, 90_000);
afterAll(async () => {
  if (shots && s) await s.see(shots, 'left');
  await s?.stop();
});

test('1 to 4. who stands in sees what waits apart, and decides with both names', async () => {
  await arrives('Une bibliothèque');
  await waiting(1);
  await hers.getByRole('heading', { name: 'En votre absence' }).waitFor();
  await hers.getByLabel('Qui répond à votre place').selectOption({ label: 'Claire' });
  await hers.getByLabel('Dernier jour').fill(day(3));
  await shot(hers, 'away-form');
  await hers.getByRole('button', { name: 'Confier' }).click();
  await hers.getByText(/^Claire vous remplace jusqu’au/).waitFor();
  await shot(hers, 'away-set');
  const apart = page.locator('.forw');
  await apart.getByRole('heading', { name: /À la place d’Awa/ }).waitFor();
  await apart.getByText(/^jusqu’au .+, puis ce qui reste lui revient$/).waitFor();
  await arrives('Une seconde table');
  await until(async () => (await apart.locator('.dc').count()) === 2);
  await shot(page, 'in-place');
  await nothingOver(page);
  await apart.locator('.dc.open').getByRole('button', { name: 'Envoyer', exact: true }).click();
  await until(async () => (await apart.locator('.dc').count()) === 1);
});

test('5 and 6. on coming back: what was decided, what is left, and read', async () => {
  await hers.goto(`${s.world.url}${c.at}/today`);
  const card = hers.locator('.backc');
  await card.getByRole('heading', { name: /^Claire vous remplace jusqu’au/ }).waitFor();
  await card.getByText(/Claire, à la place d’Awa, a accepté/).waitFor();
  await shot(hers, 'back-during');
  await card.getByRole('button', { name: 'Je suis de retour' }).click();
  await card.getByRole('heading', { name: 'Pendant votre absence' }).waitFor();
  await hers.locator('.dc').first().waitFor();
  expect(await hers.locator('.forw').count()).toBe(0);
  await shot(hers, 'back-after');
  await until(async () => (await page.locator('.forw').count()) === 0);
  // The decision itself, opened later, still says for whom.
  await card.locator('.lnk').first().click();
  await hers.getByText(/Claire, à la place d’Awa, a répondu/).waitFor();
  await hers.goBack();
  await card.getByRole('button', { name: 'C’est lu' }).click();
  await until(async () => (await card.count()) === 0);
});

test('1. who manages says it for someone', async () => {
  const admin = await s.open(`${c.at}/administration`, { as: claire });
  await admin.getByRole('button', { name: 'Absence de Awa' }).click();
  const box = admin.getByRole('dialog');
  await box.getByLabel('Qui répond à sa place').selectOption({ label: 'Claire' });
  await box.getByLabel('Premier jour').fill(day(5));
  await box.getByLabel('Dernier jour').fill(day(2));
  await shot(admin, 'away-dialog');
  await box.getByLabel('Dernier jour').fill(day(8));
  await box.getByRole('button', { name: 'Confier' }).click();
  await box.getByText(/^Remplacement par Claire du /).waitFor();
  await box.getByRole('button', { name: 'Annuler l’absence' }).click();
  await box.getByRole('button', { name: 'Confier' }).waitFor();
  await admin.close();
});

test('13 to 15. versions: the difference first, then back, unless it is frozen', async () => {
  await inSpace(s.world.db, c.id, (tx) =>
    tx.query(`update changes set at = at - interval '1 hour' where effects::text like $1`, [
      `%${ids.quote}%`,
    ]),
  );
  const lines = [
    { what: 'Chaise en hêtre', n: 6 },
    { what: 'Livraison', n: 1 },
  ];
  await write(claire, update(ids.quote, { lines, title: 'Six chaises' }));
  await page.goto(`${s.world.url}${c.at}/base/${orders}/${ids.quote}`);
  const list = page.locator('.vrs');
  await list.getByText('Version 2, celle d’aujourd’hui').waitFor();
  await list.scrollIntoViewIfNeeded();
  await shot(page, 'versions');
  await list.getByRole('button', { name: 'Voir la différence' }).click();
  const box = page.getByRole('dialog');
  await box.getByRole('heading', { name: 'Version 1 et aujourd’hui' }).waitFor();
  await box.getByText('Livraison').waitFor();
  await shot(page, 'difference');
  await box.getByRole('button', { name: 'Revenir à cette version' }).click();
  await list.getByText('Version 3, celle d’aujourd’hui').waitFor();
  await list.getByText(/^Remis comme avant/).waitFor();
  await page.getByRole('heading', { level: 1, name: 'Six chaises de salle' }).waitFor();
  await write(claire, update(ids.quote, { state: 'Envoyé' }));
  await page
    .getByText(/Version 3$|Version 4, celle/)
    .first()
    .waitFor();
  await list.getByRole('button', { name: 'Voir la différence' }).last().click();
  await box.getByText(/Cette fiche est «\sEnvoyé\s»/).waitFor();
  expect(await box.getByRole('button', { name: 'Revenir à cette version' }).count()).toBe(0);
  await box.getByRole('button', { name: 'Fermer' }).last().click();
});

test('16 to 20. goes back on an agent, as it is shown', async () => {
  await agent(ids.round, { ends: '2027-01-31' });
  await agent(ids.beech, { least: 1 });
  await agent(ids.bedside, { begins: '2026-12-22', least: 2 });
  await write(claire, update(ids.bedside, { begins: '2026-12-28' }));
  await page.goto(`${s.world.url}${c.at}/history`);
  await page.getByRole('link', { name: 'Revenir sur un agent' }).click();
  await page.getByLabel('Agent').selectOption({ label: 'Lira' });
  const will = page.locator('.udo section', { hasText: 'Sera annulé' });
  await until(async () => (await will.locator('li').count()) === 3);
  await will.getByText(/Claire a changé le reste depuis/).waitFor();
  await shot(page, 'go-back');
  await nothingOver(page);
  // Someone writes meanwhile: the screen follows, and never does what it did not show.
  await write(claire, update(ids.beech, { least: 3 }));
  const kept = page.locator('.udo section', { hasText: 'Gardé' });
  await kept.getByText('Claire l’a changé depuis').waitFor();
  await will.getByRole('checkbox').last().uncheck();
  await page.getByRole('button', { name: 'Annuler 1 changement', exact: true }).waitFor();
  await shot(page, 'go-back-off');
  await until(() => page.getByRole('button', { name: 'Annuler 1 changement' }).isEnabled());
  await page.getByRole('button', { name: 'Annuler 1 changement' }).click();
  await page.waitForURL(/\/history$/);
  const values = async (id: string) => (await claire.get(`${c.api}/records/${id}`)).body.values;
  expect(await values(ids.bedside)).toMatchObject({ begins: '2026-12-28', least: 1 });
  expect(await values(ids.round)).toMatchObject({ ends: '2027-01-31' });
  await page.getByText(/a annulé 1 changement de Lira, qui demande désormais/).waitFor();
});

test('9 to 12, 21 and 22. everything in one page, filtered, undone, at every size', async () => {
  const lines = page.locator('.past li');
  await page.getByRole('heading', { name: 'Aujourd’hui' }).waitFor();
  const last = new Date(`${day(3)}T12:00`).toLocaleDateString('fr', {
    day: 'numeric',
    month: 'long',
  });
  await page.getByText(`Awa a confié à Claire ce qui l’attend, jusqu’au ${last}`).waitFor();
  await page
    .getByText(/avec l’accord de Claire, à la place d’Awa/)
    .first()
    .waitFor();
  await shot(page, 'history');
  await nothingOver(page);
  const filter = page.getByRole('group', { name: 'Historique' });
  await filter.getByRole('button', { name: 'Envois' }).click();
  await until(async () => (await lines.count()) === 1);
  await lines.getByText(/a écrit à lea@example.com/).waitFor();
  await filter.getByRole('button', { name: 'Réglages' }).click();
  await page.getByText(/a rejoint l’entreprise/).waitFor();
  await shot(page, 'history-settings');
  await filter.getByRole('button', { name: 'Agents' }).click();
  const one = lines.filter({ hasText: 'Table ronde 140 cm' }).first();
  await one.getByRole('button', { name: 'Annuler' }).click();
  await one.getByText('Annulé par Claire').waitFor();
  await page.goto(`${s.world.url}${c.at}/administration?show=journal`);
  await page.waitForURL(/\/history$/);
  await page.setViewportSize({ width: 1024, height: 800 });
  await lines.first().waitFor();
  await nothingOver(page);
  await shot(page, 'history-1024');
  for (const [name, path] of [
    ['history', 'history'],
    ['go-back', `history/back?agent=${lira}`],
    ['record', `base/${orders}/${ids.quote}?beside=no`],
    ['members', 'administration?show=members'],
  ] as const) {
    const small = await s.open(`${c.at}/${path}`, { as: claire, size: PHONE, theme: 'dark' });
    await small.locator('.past li, .udo li, .udo .tx, .vrs li, .tl').first().waitFor();
    if (name === 'record') await small.locator('.vrs').scrollIntoViewIfNeeded();
    await shot(small, `phone-${name}`);
    await nothingOver(small);
    if (name === 'record') {
      await small.getByRole('button', { name: 'Voir la différence' }).last().click();
      await small.getByRole('dialog').waitFor();
      await shot(small, 'phone-difference');
    }
    await small.close();
  }
  const english = await s.open(`${c.at}/history`, { as: claire, lang: 'en', theme: 'dark' });
  await english.getByText(/Awa handed over to Claire what waits for them/).waitFor();
  await shot(english, 'history-en');
  // By the keyboard: the filters, then a line.
  await english.getByRole('button', { name: 'All', exact: true }).focus();
  await english.keyboard.press('Tab');
  await english.keyboard.press('Enter');
  await english.waitForURL(/kind=people/);
  expect(s.complaints).toEqual([]);
  expect(s.world.errors).toEqual([]);
});
