import { mkdir, readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Locator, Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, type Person, PHONE, type Stage, written } from './stage.ts';

let s: Stage;
let ada: Person;
let bob: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let nora: string;
let page: Page;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
const agent = async () =>
  (await ada.get(`${c.api}/work`)).body.agents.find((a: { id: string }) => a.id === nora)
    .definition;
/** The only skill she has, as it is kept. */
const kept = async () => (await ada.get(`${c.api}/skills/${(await agent()).skills.at(-1)}`)).body;
/** The editor is there, not the plain box that stands in for it. */
const ready = (at: Locator) => at.locator('.cm-content').first().waitFor();
const skill = async (p: Page, name?: string) => {
  await p.goto(`${s.world.url}${c.at}/agents/${nora}?beside=about`);
  await p
    .getByRole('button', { name: name ? new RegExp(name) : 'Ajouter une compétence' })
    .first()
    .click();
  const box = p.getByRole('dialog');
  await ready(box);
  return box;
};
const text = (box: Locator) => box.getByRole('textbox', { name: /méthode|savoir|Comment/i }).last();
const paste = (at: Locator, held: Record<string, string>) =>
  at.evaluate((e, held) => {
    const data = new DataTransfer();
    for (const [type, value] of Object.entries(held)) data.setData(type, value);
    e.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  }, held);

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  bob = await s.world.person('bob', 'fr');
  c = await s.company(ada);
  await s.world.join(c.api, ada, bob, 'member');
  const { agents } = (await ada.get(`${c.api}/work`)).body;
  nora = agents.find((a: { definition: { name: string } }) => a.definition.name === 'Nora').id;
  page = await s.open(`${c.at}/today`, { as: ada });
});
afterAll(() => s?.stop());

const METHOD = [
  '# Accueillir une demande',
  '',
  'Répondre **le jour même**.',
  '',
  '1. Lire la demande',
  '2. Chercher le client',
  '3. Proposer un rendez-vous',
  '',
  '- [ ] Adresse demandée',
].join('\n');

test('1 and 4. a method is written with its forms: lists go on, « / » and the bar offer them', async () => {
  const box = await skill(page);
  await box.getByLabel('Nom de la compétence').fill('Accueillir');
  const field = text(box);
  await field.click();
  const { keyboard } = page;
  await keyboard.type('# Accueillir une demande');
  await keyboard.press('Enter');
  await keyboard.press('Enter');
  await keyboard.type('Répondre ');
  await keyboard.press('Control+b');
  await keyboard.type('le jour même');
  await keyboard.press('Control+b');
  await keyboard.type('.');
  await keyboard.press('Enter');
  await keyboard.press('Enter');
  await keyboard.type('/etap');
  await box.getByRole('option', { name: 'Étapes' }).waitFor();
  await shot(page, 'slash');
  await page.waitForTimeout(120);
  await keyboard.press('Enter');
  await keyboard.type('Lire la demande');
  await keyboard.press('Enter');
  await keyboard.type('Proposer un rendez-vous');
  // One step more in the middle: the next are counted again.
  await keyboard.press('ArrowUp');
  await keyboard.press('End');
  await keyboard.press('Enter');
  await keyboard.type('Chercher le client');
  await keyboard.press('ArrowDown');
  await keyboard.press('End');
  await keyboard.press('Enter');
  await keyboard.press('Enter');
  await keyboard.press('Enter');
  await keyboard.type('[] Adresse demandée');
  await keyboard.press('Enter');
  await keyboard.press('Enter');
  // The empty line at the end is not kept.
  expect(await written(field)).toBe(`${METHOD}\n`);
  // The title is a title, its sign out of sight.
  expect(await field.locator('.wri-h1').innerText()).toBe('Accueillir une demande');
  await shot(page, 'skill');
  await box.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await box.waitFor({ state: 'detached' });
  expect(await kept()).toMatchObject({ name: 'Accueillir', text: METHOD });
});

test('1 and 2. opened again it is the same; its signs are shown and hidden without a change', async () => {
  const box = await skill(page, 'Accueillir');
  const field = text(box);
  expect(await written(field)).toBe(METHOD);
  await box.getByRole('button', { name: 'Voir les signes' }).click();
  expect(await field.innerText()).toContain('# Accueillir une demande');
  await shot(page, 'signs');
  await box.getByRole('button', { name: 'Cacher les signes' }).click();
  expect(await written(field)).toBe(METHOD);
  // A box is ticked where it is.
  await field.locator('.wri-tick').click();
  expect(await written(field)).toContain('- [x] Adresse demandée');
  await field.locator('.wri-tick').click();
  await box.getByRole('button', { name: 'Enregistrer' }).click();
  await box.waitFor({ state: 'detached' });
  expect((await kept()).text).toBe(METHOD);
});

test('3. a page keeps its form once pasted, and nothing in it runs', async () => {
  const box = await skill(page);
  const field = text(box);
  await field.click();
  await paste(field, {
    'text/plain': 'x',
    'text/html': `<h2>Tarifs</h2><p>Voir <a href="https://exemple.fr">le site</a>, <b>sans délai</b>.</p>
      <script>window.hit = 1</script><img src="https://exemple.fr/a.png" onerror="window.hit = 1">
      <ul><li>Pose</li><li>Livraison</li></ul>
      <table><tr><th>Bois</th><th>Prix</th></tr><tr><td>Chêne</td><td>90</td></tr></table>`,
  });
  const got = await written(field);
  expect(got).toBe(
    [
      '## Tarifs',
      '',
      'Voir [le site](https://exemple.fr), **sans délai**.',
      '',
      '- Pose',
      '- Livraison',
      '',
      '| Bois | Prix |',
      '| --- | --- |',
      '| Chêne | 90 |',
    ].join('\n'),
  );
  expect(await page.evaluate(() => 'hit' in window)).toBe(false);
  // Out of the text, the table is a table; a click in a cell writes in it.
  await box.getByLabel('Nom de la compétence').click();
  await field.locator('table').waitFor();
  await shot(page, 'pasted');
  await field.locator('td', { hasText: 'Chêne' }).click();
  await page.keyboard.type('Vieux ');
  expect(await written(field)).toContain('| Vieux Chêne | 90 |');
  // An address on words makes a link of them.
  await field.press('Control+a');
  await page.keyboard.type('ici');
  await field.press('Control+a');
  await paste(field, { 'text/plain': 'https://exemple.fr/ici' });
  expect(await written(field)).toBe('[ici](https://exemple.fr/ici)');
  // The whole window, then back, the caret still in the text.
  await box.getByRole('button', { name: 'Agrandir' }).click();
  await shot(page, 'wide');
  await page.keyboard.press('Escape');
  await box.getByRole('button', { name: 'Agrandir' }).waitFor();
  await box.getByRole('button', { name: 'Annuler' }).click();
});

test('8. nothing leaves empty or too long, and it is said; who may not change it reads it', async () => {
  const box = await skill(page);
  await box.getByLabel('Nom de la compétence').fill('Vide');
  await box.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await box.getByText('Écrivez quelque chose ici.').waitFor();
  const field = text(box);
  await expect.poll(() => field.evaluate((e) => e === document.activeElement)).toBe(true);
  await field.fill('a'.repeat(50_001));
  await box.getByText(/Texte trop long\s:\s50.?001\scaractères/).waitFor();
  await box.getByRole('button', { name: 'Ajouter', exact: true }).click();
  expect((await agent()).skills).toHaveLength(1);
  await box.getByRole('button', { name: 'Annuler' }).click();

  const his = await s.open(`${c.at}/agents/${nora}?beside=about`, { as: bob });
  const { name } = await kept();
  await his.getByRole('button', { name: new RegExp(`^${name}`) }).click();
  const read = his.getByRole('dialog');
  await read.locator('.wri-read').waitFor();
  expect(await read.locator('.cm-content').count()).toBe(0);
  await shot(his, 'read-only');
});

test('5. a message is written in its form; Enter sends it, and a list goes on with Shift', async () => {
  await page.goto(`${s.world.url}${c.at}/talks/new`);
  await page.getByRole('main').getByRole('button', { name: 'Nora' }).click();
  const box = page.getByRole('main').getByRole('textbox').last();
  await ready(page.locator('.box'));
  await box.click();
  await page.keyboard.type('Trois points :');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('- la pose');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('le prix');
  expect(await written(box)).toBe('Trois points :\n- la pose\n- le prix');
  await page.getByRole('button', { name: 'Mise en forme' }).click();
  await page.getByRole('toolbar', { name: 'Mise en forme' }).waitFor();
  await shot(page, 'message');
  await box.click();
  await page.keyboard.press('Enter');
  await page.getByRole('log').getByRole('listitem').filter({ hasText: 'le prix' }).waitFor();
  expect(await written(page.getByRole('main').getByRole('textbox').last())).toBe('');
});

test('6. a team shows what it is for in its form', async () => {
  const { teams } = (await ada.get(`${c.api}/work`)).body;
  const team =
    teams[0] ??
    (await ada.post(`${c.api}/teams`, { definition: { name: 'Atelier', members: [] } })).body;
  await page.goto(`${s.world.url}${c.at}/teams/${team.id}?tab=team`);
  await page
    .getByRole('button', { name: /Modifier/ })
    .first()
    .click();
  const box = page.getByRole('dialog');
  await ready(box);
  await box.getByRole('textbox', { name: 'À quoi elle sert' }).fill('Répondre **dans la journée**');
  await box.getByRole('button', { name: 'Enregistrer' }).click();
  await box.waitFor({ state: 'detached' });
  await page.locator('.md strong', { hasText: 'dans la journée' }).waitFor();
  await shot(page, 'team');
});

test('10. the editor is in a file of its own, that opening a page does not wait for', async () => {
  const dir = join(import.meta.dirname, '../dist/assets');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.js'));
  const [editor] = files.filter((f) => f.startsWith('editor'));
  expect(editor).toBeDefined();
  const html = await readFile(join(dir, '../index.html'), 'utf8');
  expect(html).not.toContain(editor!);
  expect((await stat(join(dir, editor!))).size).toBeLessThan(420_000);
});

test('11. on a phone and a tablet, in English and in the dark', async () => {
  const phone = await s.open(`${c.at}/agents/${nora}?beside=about`, {
    as: ada,
    size: PHONE,
    lang: 'en',
    theme: 'dark',
  });
  await phone
    .getByRole('button', { name: /Accueillir/ })
    .first()
    .click();
  await ready(phone.getByRole('dialog'));
  await shot(phone, 'phone');
  const tablet = await s.open(`${c.at}/agents/${nora}?beside=about`, {
    as: ada,
    size: { width: 1024, height: 768 },
    theme: 'dark',
  });
  await tablet
    .getByRole('button', { name: /Accueillir/ })
    .first()
    .click();
  await ready(tablet.getByRole('dialog'));
  await shot(tablet, 'tablet');
  expect(s.complaints).toEqual([]);
});
