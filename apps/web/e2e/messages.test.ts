import { mkdir } from 'node:fs/promises';
import { inSystem } from '@kete/core';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, type Person, PHONE, type Stage, written } from './stage.ts';

let s: Stage;
let ada: Person;
let bob: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let hers: Page;
let his: Page;
let talk: string;
let record: { id: string; model: string };
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
const log = (p: Page, name = 'Conversation') => p.getByRole('log', { name });
const box = (p: Page) => p.getByRole('textbox', { name: 'Écrire à Atelier' });
const said = (p: Page, text: string) => log(p).locator('.cv-i', { hasText: text }).last();
const write = async (p: Page, text: string) => {
  await box(p).fill(text);
  await p.keyboard.press('Enter');
};
/** What is behind « ⋯ » on the message that says this. */
async function more(p: Page, text: string, name: string) {
  await said(p, text).hover();
  await said(p, text).getByRole('button', { name: 'Autres gestes' }).click();
  await p.getByRole('menuitem', { name, exact: true }).click();
}
const story = async () => (await ada.get(`${c.api}/cases/${talk}`)).body;
const stored = (sql: string, ...values: unknown[]) =>
  inSystem(s.world.db, async (tx) => (await tx.query(sql, values)).rows);

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  bob = await s.world.person('bob', 'fr');
  c = await s.company(ada);
  await s.world.join(c.api, ada, bob, 'member');
  await s.world.machine(ada);
  const { agents } = (await ada.get(`${c.api}/work`)).body;
  const nora = agents.find((a: { definition: { name: string } }) => a.definition.name === 'Nora');
  const members = [
    { kind: 'person', id: bob.id },
    { kind: 'agent', id: nora.id },
  ];
  talk = (await ada.post(`${c.api}/talks`, { with: members, title: 'Atelier', group: true })).body
    .id;
  await ada.post(`${c.api}/cases/${talk}/lead`, { lead: 'none' });
  const model = (await ada.get(`${c.api}/models`)).body[0].id;
  await ada.post(`${c.api}/changes`, {
    ops: [{ kind: 'record.create', model, values: { title: 'Paul Aubry' } }],
  });
  [record] = (await ada.get(`${c.api}/search?q=aubry`)).body;
  [hers, his] = await Promise.all([
    s.open(`${c.at}/talks/${talk}`, { as: ada }),
    s.open(`${c.at}/talks/${talk}`, { as: bob }),
  ]);
}, 60_000);
afterAll(async () => {
  if (shots) await s.see(shots, 'messages');
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('1. a record goes with a message: seen, opened, read by the agent', async () => {
  await hers.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await hers.getByRole('menu').waitFor();
  await shot(hers, 'add');
  await hers.getByRole('menuitem', { name: 'Joindre une fiche' }).click();
  const window = hers.getByRole('dialog');
  await window.getByRole('searchbox').fill('zzzz');
  await window.getByText('Rien à ce nom.').waitFor();
  await window.getByRole('searchbox').fill('aub');
  await window.getByRole('button', { name: /Paul Aubry/ }).waitFor();
  await shot(hers, 'pick');
  await window.getByRole('button', { name: /Paul Aubry/ }).click();
  await hers.getByRole('button', { name: 'Retirer Paul Aubry' }).waitFor();
  // One goes on writing at once.
  await hers.keyboard.type('@Nora c’est pour eux');
  await shot(hers, 'held');
  await hers.keyboard.press('Enter');
  await log(his)
    .getByRole('link', { name: /Paul Aubry/ })
    .waitFor();
  expect(await hers.getByRole('button', { name: 'Retirer Paul Aubry' }).count()).toBe(0);
  await log(hers).getByText('You said: @Nora c’est pour eux').waitFor();
  await log(his)
    .getByRole('link', { name: /Paul Aubry/ })
    .click();
  await his.waitForURL(new RegExp(record.id));
  await his.goBack();
  await log(his)
    .getByRole('link', { name: /Paul Aubry/ })
    .waitFor();
});

test('2. whoever may not see it reads that it is kept, not its name', async () => {
  const right = (level: string) =>
    ada.put(`${c.api}/rights`, { who: { kind: 'one', id: bob.id }, page: record.model, level });
  expect((await right('none')).status).toBeLessThan(300);
  await his.reload();
  await log(his).getByText('Fiche réservée ou supprimée').waitFor();
  expect(await log(his).getByText('Aubry').count()).toBe(0);
  await shot(his, 'kept');
  // The refusal is what is asked for here.
  expect(s.complaints.splice(0).filter((line) => !/40[34]/.test(line))).toEqual([]);
  expect((await right('write')).status).toBeLessThan(300);
  await his.reload();
  await log(his)
    .getByRole('link', { name: /Paul Aubry/ })
    .waitFor();
  s.complaints.splice(0);
});

test('3. what people write is laid out, names stand out, nothing runs', async () => {
  await box(hers).fill('gras');
  await hers.keyboard.press('Control+a');
  await hers.keyboard.press('Control+b');
  expect(await written(box(hers))).toBe('**gras**');
  await hers.keyboard.press('Control+i');
  expect(await written(box(hers))).toBe('***gras***');
  await hers.keyboard.press('Control+b');
  expect(await written(box(hers))).toBe('*gras*');
  await write(
    hers,
    [
      '**Pose vendredi**, @bob',
      'arriver à *8 h*, ~20 min ou ~30 min',
      '',
      '- la scie',
      '- les vis',
      '',
      '<img src=x onerror="document.title=1"> <script>alert(1)</script>',
    ].join('\n'),
  );
  const it = said(his, 'Pose vendredi');
  await it.waitFor();
  expect(await it.locator('strong').innerText()).toBe('Pose vendredi');
  expect(await it.locator('em').innerText()).toBe('8 h');
  expect(await it.locator('b', { hasText: '@bob' }).count()).toBe(1);
  expect(await it.locator('li').count()).toBe(2);
  expect(await it.locator('del, script, img').count()).toBe(0);
  expect(await it.locator('.md p').first().innerText()).toMatch(/@bob\narriver/);
  await shot(his, 'laid-out');
});

test('4 and 5. said better: seen at once, found, and who is named then is called once', async () => {
  await write(hers, 'La pose coûte 480 euros');
  await said(his, '480').waitFor();
  await more(hers, '480', 'Modifier');
  const again = log(hers).getByRole('textbox', { name: 'Modifier votre message' });
  await again.fill('non');
  await hers.keyboard.press('Escape');
  await said(hers, '480').waitFor();
  await more(hers, '480', 'Modifier');
  await shot(hers, 'rewriting');
  await again.fill('@Nora la pose coûte 520 euros');
  await hers.keyboard.press('Enter');
  // The agent may have answered already, and says it again: any of them, not the last.
  await log(his).locator('.cv-i', { hasText: '520' }).getByText('modifié').first().waitFor();
  expect(await log(his).getByText('480').count()).toBe(0);
  await log(hers).getByText('You said: @Nora la pose coûte 520 euros').waitFor();
  // Her own, and not the answer that repeats it.
  const own = log(hers).locator('.cv-i:has(.me)', { hasText: '520' });
  await own.hover();
  await own.getByRole('button', { name: 'Autres gestes' }).click();
  await hers.getByRole('menuitem', { name: 'Modifier' }).click();
  await again.fill('@Nora la pose coûte 530 euros');
  await hers.keyboard.press('Enter');
  await said(his, '530').waitFor();
  await expect
    .poll(async () => (await story()).runs.every((r: { state: string }) => r.state === 'done'))
    .toBe(true);
  const { messages } = await story();
  const at = messages.find((m: { text: string }) => m.text.includes('530')).id;
  expect(await stored('select 1 from runs where starts_with(key, $1)', `talk|${at}|`)).toHaveLength(
    1,
  );
  const find = async (q: string) =>
    (await ada.get(`${c.api}/said?text=${q}&talk=${talk}`)).body.found.length;
  expect(await find('530')).toBe(1);
  expect(await find('480')).toBe(0);
  await shot(his, 'edited');
});

test('6 and 7. taken back: nothing of it is kept, its thread is', async () => {
  await write(hers, 'Pas pour ici');
  await said(his, 'Pas pour ici').waitFor();
  // Another's: neither changed nor taken away.
  await said(his, 'Pas pour ici').hover();
  await said(his, 'Pas pour ici').getByRole('button', { name: 'Autres gestes' }).click();
  await his.getByRole('menuitem', { name: 'Copier' }).waitFor();
  expect(await his.getByRole('menuitem', { name: 'Modifier' }).count()).toBe(0);
  expect(await his.getByRole('menuitem', { name: 'Supprimer' }).count()).toBe(0);
  await shot(his, 'menu-other');
  await his.keyboard.press('Escape');
  await said(his, 'Pas pour ici').getByRole('button', { name: 'Répondre dans le fil' }).click();
  const thread = his.getByRole('complementary', { name: 'Fil' });
  await thread.getByRole('textbox').fill('Ah bon ?');
  await his.keyboard.press('Enter');
  await log(hers)
    .getByRole('button', { name: /1 réponse/ })
    .waitFor();
  await more(hers, 'Pas pour ici', 'Épingler ce message');
  await his.getByRole('button', { name: /Message épinglé/ }).waitFor();
  await said(hers, 'Pas pour ici').hover();
  await said(hers, 'Pas pour ici').getByRole('button', { name: 'Autres gestes' }).click();
  await shot(hers, 'menu');
  await hers.getByRole('menuitem', { name: 'Supprimer' }).click();
  const sure = hers.getByRole('dialog');
  await sure.getByText('Les réponses de son fil restent.').waitFor();
  await shot(hers, 'sure');
  await sure.getByRole('button', { name: 'Supprimer' }).click();
  await log(his).getByText('Message supprimé').first().waitFor();
  await expect.poll(() => his.getByText('Pas pour ici').count()).toBe(0);
  expect(await his.getByRole('button', { name: /Message épinglé/ }).count()).toBe(0);
  expect(await stored(`select 1 from messages where text like '%Pas pour ici%'`)).toEqual([]);
  await shot(his, 'gone');
  await his.keyboard.press('Escape');

  await write(hers, 'Une erreur');
  await said(his, 'Une erreur').waitFor();
  await more(hers, 'Une erreur', 'Supprimer');
  await hers.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect.poll(() => said(his, 'Une erreur').count()).toBe(0);
});

test('8. stopped by anyone there: what it wrote stays, and who stopped it', async () => {
  await write(hers, `@Nora SLOW ${'un deux trois quatre '.repeat(15)}`);
  await log(his).locator('.cv-writing', { hasText: 'un deux trois' }).waitFor();
  await shot(his, 'working');
  await log(his).getByRole('button', { name: 'Arrêter' }).click();
  await log(hers).getByText('Nora arrêté par bob').waitFor();
  await expect.poll(async () => (await story()).messages.at(-1).text).toMatch(/^un deux/);
  await said(hers, 'Nora arrêté par bob').getByText('un deux').first().waitFor();
  await shot(hers, 'stopped');
  await write(hers, '@Nora et maintenant ?');
  await log(hers).getByText('You said: @Nora et maintenant ?').waitFor();
});

test('9 and 10. by keyboard, on a phone, in the dark, in English', async () => {
  await said(hers, 'You said: @Nora et maintenant').getByRole('button', { name: 'Réagir' }).focus();
  await hers.getByRole('button', { name: 'Autres gestes' }).last().focus();
  await hers.keyboard.press('Enter');
  await expect
    .poll(() => hers.evaluate(() => document.activeElement?.getAttribute('role')))
    .toBe('menuitem');
  await hers.keyboard.press('ArrowDown');
  await hers.keyboard.press('Escape');
  expect(await hers.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe(
    'Autres gestes',
  );

  const phone = await s.open(`${c.at}/talks/${talk}`, {
    as: ada,
    size: PHONE,
    theme: 'dark',
    lang: 'en',
  });
  await phone.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const it = log(phone).locator('.cv-i', { hasText: '530' }).first();
  await it.getByText('530').tap();
  await it.getByRole('button', { name: 'More actions' }).tap();
  await phone.getByRole('menuitem', { name: 'Edit' }).waitFor();
  await shot(phone, 'phone-menu');
  await phone.getByRole('menuitem', { name: 'Copy' }).tap();
  await phone.getByText('Copied').waitFor();
  expect(await phone.evaluate(() => navigator.clipboard.readText())).toBe(
    '@Nora la pose coûte 530 euros',
  );
  await it.getByRole('button', { name: 'More actions' }).tap();
  await phone.getByRole('menuitem', { name: 'Edit' }).tap();
  await log(phone).getByRole('textbox', { name: 'Edit your message' }).waitFor();
  await shot(phone, 'phone-edit');
  const wide = await phone.evaluate(() => document.documentElement.scrollWidth);
  expect(wide).toBeLessThanOrEqual(PHONE.width);
  const size = { width: 1024, height: 768 };
  const tablet = await s.open(`${c.at}/talks/${talk}`, { as: ada, size, theme: 'dark' });
  await log(tablet)
    .getByRole('link', { name: /Paul Aubry/ })
    .scrollIntoViewIfNeeded();
  await shot(tablet, 'tablet');
});
