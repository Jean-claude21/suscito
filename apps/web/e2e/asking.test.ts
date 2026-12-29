/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { firm, fits, shot, tasks } from './firm.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let bea: Person;
let f: Awaited<ReturnType<typeof firm>>;
let page: Page;
let home: string;
let steps: string;
let projects: string;
let model: string;
let bail: string;
const panel = (p = page) => p.locator('.askp');
const words = (p = page) => panel(p).getByRole('textbox');
const send = (p = page) => panel(p).getByRole('button', { name: /^(Envoyer|Send)$/ });
const ask = (p = page) => p.getByRole('button', { name: /^(Demander à|Ask) Sacha$/ });
const show = async (p = page) => {
  await panel(p).getByRole('button', { name: 'Ajouter', exact: true }).click();
  await p.getByRole('menuitem', { name: 'Montrer un élément de la page' }).click();
  await p.locator('.ptbar').waitFor();
};
/** What the last conversation with the agent holds, as the server keeps it. */
const last = async () => {
  const [talk] = (await ada.get(`${f.api}/cases?kind=talk`)).body as { id: string }[];
  const { messages, case: held } = (await ada.get(`${f.api}/cases/${talk!.id}`)).body;
  return { id: talk!.id, held, mine: messages.filter((m: any) => m.actor.id === ada.id) as any[] };
};

beforeAll(async () => {
  if (process.env.SHOTS) await mkdir(process.env.SHOTS, { recursive: true });
  s = await createStage();
  [ada, bea] = await Promise.all([s.world.person('Ada', 'fr'), s.world.person('Bea', 'fr')]);
  f = await firm(s, ada, ['projects']);
  await s.world.join(f.api, ada, bea, 'member');
  bail = (await tasks(f, ada.id))[1]!;
  model = f.model('Tâches du projet');
  const { apps } = (await ada.get(`${f.api}/menu`)).body;
  const { pages } = apps.find((a: any) => a.id === f.apps.projects);
  const at = (name: string) =>
    `${f.at}/apps/${f.apps.projects}/${pages.find((p: any) => p.name === name).id}`;
  home = at('Accueil');
  steps = at('Tâches');
  projects = at('Projets');
  page = await s.open(home, { as: ada });
}, 90_000);
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'left');
  await s.stop();
  expect(s.complaints).toEqual([]);
});

describe('the agent where one works', () => {
  it('1, 2. beside the page, it knows where one is, and stays from page to page', async () => {
    await ask().click();
    await panel().getByText('Sacha sait que vous êtes sur').waitFor();
    await shot(page, 'beside');
    await fits(page);
    await words().fill('Où en est-on ?');
    await send().click();
    await panel().getByText('You said: Où en est-on ?').waitFor();
    const { mine, id } = await last();
    expect(mine[0].pointed.holds.length).toBeGreaterThan(1);
    expect(mine[0].pointed.holds.every((h: any) => h.model)).toBe(true);
    await shot(page, 'answered');
    await page.goto(s.world.url + steps);
    await ask().click();
    await page.locator('.sift button', { hasText: 'À moi' }).click();
    await words().fill('Et là ?');
    await send().click();
    await panel().getByText('You said: Et là ?').waitFor();
    const now = (await last()).mine.at(-1);
    expect(now.pointed.label).toContain('À moi');
    expect(now.pointed.holds[0].where).toContainEqual(expect.objectContaining({ value: ada.id }));
    // Said once: the page did not change.
    await words().fill('Merci');
    await send().click();
    await panel().getByText('You said: Merci').waitFor();
    expect((await last()).mine.at(-1).pointed).toBe(null);
    await page.getByRole('link', { name: 'Accueil', exact: true }).last().click();
    await panel().getByText('You said: Merci').waitFor();
    await panel().getByRole('link', { name: 'Ouvrir dans Discussions' }).click();
    await page.getByRole('log').getByText('You said: Merci').waitFor();
    expect(page.url()).toContain((await last()).id);
    expect(id).toBeTruthy();
  });

  it('3, 4. one shows a block, a card, a record, a field; nothing opens meanwhile', async () => {
    await page.goto(s.world.url + steps);
    await ask().click();
    await show();
    const card = page.locator('.vw-card', { hasText: 'Signer le bail' });
    await shot(page, 'pointing');
    await card.click();
    expect(page.url()).not.toContain('record=');
    await panel().getByText('Vous montrez').waitFor();
    await panel().locator('.tray').getByText('Signer le bail').waitFor();
    await shot(page, 'shown');
    await panel().getByRole('button', { name: 'Que faire ensuite ?' }).click();
    await panel().getByText('You said: Que faire ensuite ?').waitFor();
    expect((await last()).mine[0].pointed).toMatchObject({
      label: 'Signer le bail',
      holds: [{ model, record: bail }],
    });
    await panel().locator('.pta', { hasText: 'Signer le bail' }).click();
    await page.waitForURL(`**/base/${model}/${bail}`);
    await show();
    await page.locator('#main .recs dt', { hasText: 'Étape' }).click();
    await panel().locator('.tray').getByText('Étape, Signer le bail').waitFor();
    await shot(page, 'field');
    await panel()
      .getByRole('button', { name: /^Retirer/ })
      .click();
    expect(await panel().locator('.tray').count()).toBe(0);
    // With the keyboard alone; Escape stops.
    await show();
    await page.keyboard.press('Escape');
    await expect.poll(() => page.locator('.ptbar').count()).toBe(0);
    await show();
    await page.locator('#main [data-pt]:not([data-page])').nth(1).focus();
    await page.keyboard.press('Enter');
    await panel().getByText('Vous montrez').waitFor();
    expect(await page.locator('#main [role=button][aria-label^="Montrer "]').count()).toBe(0);
    // A line of a list.
    await page.goto(s.world.url + projects);
    await ask().click();
    await show();
    await page.locator('#main [data-row]', { hasText: 'Changer de local' }).click();
    await panel().locator('.tray').getByText('Changer de local').waitFor();
    expect(page.url()).not.toContain('record=');
    await page.goto(s.world.url + home);
    await ask().click();
    await show();
    const block = page.locator('.tile1').last();
    const name = await block.locator('header h3').first().innerText();
    await block.locator('header h3').first().click();
    await panel().locator('.tray').getByText(name, { exact: true }).waitFor();
    expect(page.url()).toContain(home);
  });

  it('5. a ready task leaves in one gesture with its block; one to complete waits', async () => {
    await page.goto(s.world.url + home);
    const block = page.locator('.tile1').last();
    const name = await block.locator('header h3').first().innerText();
    const face = block.getByRole('button', { name: /^Demander à Sacha/ });
    await face.click();
    await shot(page, 'menu');
    await page.getByRole('menuitem', { name: 'Dire ce qui bloque' }).click();
    await panel()
      .getByText(/You said: Quelles tâches/)
      .waitFor();
    const { mine } = await last();
    expect(mine).toHaveLength(1);
    expect(mine[0].pointed.label).toBe(name);
    await face.click();
    await page.getByRole('menuitem', { name: 'Découper un travail' }).click();
    await expect.poll(() => words().innerText()).toContain('Découpe ce travail en tâches');
    expect((await last()).mine).toHaveLength(1);
    await panel().getByText('Vous montrez').waitFor();
    await shot(page, 'complete');
  });

  it('8. who manages changes them; others do not see how', async () => {
    const block = page.locator('.tile1').last();
    await block.getByRole('button', { name: /^Demander à Sacha/ }).click();
    await page.getByRole('menuitem', { name: 'Changer ces tâches' }).click();
    const box = page.getByRole('dialog');
    await shot(page, 'tasks');
    await fits(page);
    await box.getByRole('button', { name: 'Ajouter une tâche' }).click();
    await box.getByLabel('Nom').last().fill('Compter');
    await box.getByLabel('Ce qu’on demande').last().fill('Combien de tâches sont finies ?');
    await box.getByRole('button', { name: 'Enregistrer' }).click();
    await box.waitFor({ state: 'detached' });
    const hers = await s.open(steps, { as: bea });
    await ask(hers).click();
    await panel(hers).getByRole('button', { name: 'Compter' }).waitFor();
    await hers.goto(s.world.url + home);
    await hers
      .locator('.tile1')
      .last()
      .getByRole('button', { name: /^Demander à Sacha/ })
      .click();
    await hers.getByRole('menuitem', { name: 'Compter' }).waitFor();
    expect(await hers.getByRole('menuitem', { name: 'Changer ces tâches' }).count()).toBe(0);
    await hers.context().close();
  });

  it('10, 11. alone in a tab, on a phone, in the dark, in English', async () => {
    const alone = await s.open(`${f.at}/alone/${f.apps.projects}`, { as: ada });
    await ask(alone).click();
    await panel(alone).getByRole('button', { name: 'Dire ce qui bloque' }).first().click();
    await panel(alone)
      .getByText(/You said: Quelles tâches/)
      .waitFor();
    expect(await panel(alone).getByRole('link', { name: 'Ouvrir dans Discussions' }).count()).toBe(
      0,
    );
    await shot(alone, 'alone');
    await alone.context().close();
    const phone = await s.open(steps, { as: ada, size: PHONE });
    await ask(phone).click();
    await shot(phone, 'phone');
    const box = (await send(phone).boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
    await panel(phone).getByRole('button', { name: 'Montrer un élément de la page' }).click();
    await phone.locator('.ptbar').waitFor();
    await shot(phone, 'phone-pointing');
    await phone.locator('.vw-card').first().locator('.vw-t').click();
    await panel(phone).getByText('Vous montrez').waitFor();
    await shot(phone, 'phone-shown');
    await panel(phone).getByRole('button', { name: 'Fermer' }).click();
    await expect.poll(() => panel(phone).count()).toBe(0);
    await phone.context().close();
    const dark = await s.open(steps, { as: ada, theme: 'dark', lang: 'en' });
    await ask(dark).click();
    await panel(dark).getByText('Sacha knows you are on').waitFor();
    await dark.locator('.vw-card').first().getByRole('button').first().click();
    await dark.locator('.pan').nth(1).waitFor();
    await shot(dark, 'dark');
    await dark.context().close();
  });
});
