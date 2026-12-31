/* eslint-disable @typescript-eslint/no-explicit-any -- what the server answers is read as it comes */
import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { fakeReader } from '../../server/test/reader.ts';
import { createService, type Service } from '../../server/test/service.ts';
import { until } from '../../server/test/world.ts';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let bob: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let nora: string;
let page: Page;
let notes: Service;
const fake = fakeReader();
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
const at = (show: string) => `${s.world.url}${c.at}/agents/${nora}?show=${show}`;
const agent = async () =>
  (await ada.get(`${c.api}/work`)).body.agents.find((a: any) => a.id === nora).definition;
const part = (name: string, p = page) => p.getByRole('textbox', { name, exact: true });
const file = (name: string, text: string | Buffer) => ({
  name,
  mimeType: 'text/markdown',
  buffer: Buffer.from(text as string),
});
const service = async () => (await ada.get(`${c.api}/tools`)).body[0];
/** Written long ago: a title of their own, and spaces nobody would write again. */
const OLD = `# Nora\n\nElle accueille.\n## Étapes :\n1. Lire\n\n### Cas rares\nDemander.  \n\n\n## NEVER\n- Promettre\n`;

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  [s, notes] = await Promise.all([createStage({ reader: fake.reader }), createService('open')]);
  ada = await s.world.person('ada', 'fr');
  bob = await s.world.person('bob', 'fr');
  c = await s.company(ada);
  await s.world.join(c.api, ada, bob, 'member');
  await s.world.machine(ada);
  const { agents } = (await ada.get(`${c.api}/work`)).body;
  nora = agents.find((a: any) => a.definition.name === 'Nora').id;
  await ada.post(`${c.api}/agents`, {
    id: nora,
    definition: { ...(await agent()), instructions: OLD },
  });
  await ada.post(`${c.api}/teams`, {
    definition: {
      name: 'Accueil',
      purpose: 'Répondre à tous.',
      members: [{ kind: 'agent', id: nora }],
    },
  });
  page = await s.open(`${c.at}/agents/${nora}`, { as: ada });
}, 90_000);
afterAll(async () => {
  notes?.stop();
  await s?.stop();
  // The writer was put out, on purpose.
  expect(s?.complaints.filter((said) => !said.includes('502'))).toEqual([]);
});

test('1. an agent talks, is and does: each face by its address and by the keyboard', async () => {
  await page.getByRole('textbox', { name: 'Écrire à Nora' }).waitFor();
  const faces = page.getByRole('group', { name: 'Nora' });
  await faces.getByRole('button', { name: 'Fiche' }).focus();
  await page.keyboard.press('Enter');
  await page.waitForURL(/show=sheet/);
  for (const name of [
    'Attributions',
    'Sa façon de travailler',
    'Outils',
    'Équipes',
    'Compétences',
    'Documents de référence',
    'Mémoire',
    'Ce qu’il peut faire',
    'Où il pense',
  ])
    await page.getByRole('heading', { name: new RegExp(`^${name}`), level: 2 }).waitFor();
  await shot(page, 'sheet');
  await faces.getByRole('button', { name: 'Activité' }).click();
  await page.getByText('Rien. Il dort jusqu’à').waitFor();
  await shot(page, 'activity-new');
  await page.goBack();
  await page.getByRole('heading', { name: 'Outils' }).waitFor();
  await faces.getByRole('button', { name: 'Discussion' }).click();
  await page.getByRole('textbox', { name: 'Écrire à Nora' }).waitFor();
});

test('2 and 3. what was written opens in parts, comes back the same, and is what it will read', async () => {
  await page.goto(at('sheet'));
  await page.getByRole('button', { name: 'Modifier', exact: true }).first().click();
  await part('Étapes').getByText('Cas rares').waitFor();
  await part('Jamais').getByText('Promettre').waitFor();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('heading', { name: 'Outils' }).waitFor();
  expect((await agent()).instructions).toBe(OLD.trim());

  await page.getByRole('button', { name: 'Modifier', exact: true }).first().click();
  await part('Réussi quand').fill('La personne a sa réponse.');
  const read = page.getByRole('region', { name: 'Ce que Nora lira' });
  await read.getByRole('heading', { name: 'Réussi quand' }).waitFor();
  await read.getByText('La personne a sa réponse.').waitFor();
  await shot(page, 'way');
  // Gone elsewhere and back: what was begun is still there.
  await page.goto(at('sheet'));
  await page.getByRole('button', { name: 'Modifier', exact: true }).first().click();
  await part('Réussi quand').getByText('La personne a sa réponse.').waitFor();
  await part('Jamais').fill('- Promettre un prix');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('heading', { name: 'Outils' }).waitFor();
  const { instructions } = await agent();
  expect(instructions).toBe(
    '# Nora\n\nElle accueille.\n\n## Étapes :\n\n1. Lire\n\n### Cas rares\nDemander.\n\n## Réussi quand\n\nLa personne a sa réponse.\n\n## NEVER\n\n- Promettre un prix',
  );
  // It is what the agent is given.
  const { body: talk } = await ada.post(`${c.api}/talks`, {
    with: [{ kind: 'agent', id: nora }],
    text: 'Bonjour',
  });
  await until(async () =>
    (await ada.get(`${c.api}/cases/${talk.id}`)).body.messages.some(
      (m: any) => m.actor.kind === 'agent',
    ),
  );
});

test('4. a file is put in the right parts; one too long or not a text says why', async () => {
  await page.goto(at('way'));
  const pick = page.locator('.way-ed input[type=file]');
  await pick.setInputFiles([
    file('x.md', '---\nname: x\n---\nAccueillir.\n\n# Steps\n1. Saluer\n\n# Examples\nBonjour !'),
  ]);
  await part('Mission').getByText('Accueillir.').waitFor();
  await part('Étapes').getByText('Saluer').waitFor();
  await part('Exemples').getByText('Bonjour !').waitFor();
  expect((await part('Jamais').innerText()).trim()).not.toContain('Promettre');
  await page.getByText('C’est rempli, rien n’est enregistré.').waitFor();
  await page.getByRole('button', { name: 'Revenir à ce qui était écrit' }).click();
  await part('Jamais').getByText('Promettre un prix').waitFor();
  await pick.setInputFiles([file('x.md', Buffer.from([0xff, 0xfe, 0x00, 0x81]) as Buffer)]);
  await page.getByText('Ce fichier ne se lit pas comme un texte.').waitFor();
  await pick.setInputFiles([file('x.md', 'a'.repeat(90_000))]);
  await page.getByText('Ce fichier est trop long').waitFor();
  await pick.setInputFiles([file('x.md', 'a'.repeat(21_000))]);
  await page.getByText(/C’est trop long\s: 21/).waitFor();
  expect(await page.getByRole('button', { name: 'Enregistrer' }).isDisabled()).toBe(true);
  await page.getByRole('button', { name: 'Annuler' }).click();
});

test('5. a sentence fills the parts, to be read again; when nobody writes, nothing is lost', async () => {
  await page.goto(at('way'));
  const kept = (await agent()).instructions;
  const say = page.getByRole('textbox', { name: /^Expliquez en une phrase/ });
  await say.fill('Elle répond dans l’heure');
  fake.state.down = true;
  await page.keyboard.press('Enter');
  await page.getByText('Rien n’a pu être rédigé cette fois.').waitFor();
  expect(await say.inputValue()).toBe('Elle répond dans l’heure');
  fake.state.down = false;
  fake.state.slow = 900;
  await page.getByRole('button', { name: 'Rédiger' }).click();
  await page.getByRole('button', { name: 'Rédaction…' }).waitFor();
  await part('Mission').getByText('Elle répond dans l’heure').waitFor();
  fake.state.slow = 0;
  await part('Jamais').getByText('Promise a date').waitFor();
  await shot(page, 'drafted');
  expect((await agent()).instructions).toBe(kept);
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('heading', { name: 'Outils' }).waitFor();
  expect((await agent()).instructions).toContain('Elle répond dans l’heure');
});

test('6. a skill said in a sentence is read again, then given', async () => {
  await page.getByRole('button', { name: 'Ajouter une compétence' }).click();
  const box = page.getByRole('dialog');
  await box.getByRole('button', { name: 'Décrire' }).click();
  await box.getByLabel('Que faut-il savoir faire ?').fill('Accueillir un nouveau');
  await shot(page, 'say-skill');
  await box.getByRole('button', { name: 'Rédiger' }).click();
  await box.getByText('Rien n’est encore donné.').waitFor();
  expect(await box.getByLabel('Nom de la compétence').inputValue()).toBe('Accueillir un nouveau');
  expect((await agent()).skills).toEqual([]);
  await box.getByRole('button', { name: 'La décrire autrement' }).click();
  expect(await box.getByLabel('Que faut-il savoir faire ?').inputValue()).toBe(
    'Accueillir un nouveau',
  );
  await box.getByRole('button', { name: 'Rédiger' }).click();
  await box.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await box.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: /^Accueillir un nouveau/ }).waitFor();
  expect((await agent()).skills).toHaveLength(1);
});

test('7 and 8. a tool is given to the agent or to its team, taken back, and held to what is chosen', async () => {
  const { body } = await ada.post(`${c.api}/tools`, { url: notes.url, name: 'Carnet' });
  const id = body.connection as string;
  await s.world.call(ada.jar, 'PATCH', `${c.api}/tools/${id}`, { agents: [], shared: true });
  await page.reload();
  await page.getByText('Aucun service relié.').waitFor();
  await page.getByRole('button', { name: 'Donner un outil' }).click();
  const box = page.getByRole('dialog', { name: 'Donner un outil à Nora' });
  await box.getByRole('button', { name: 'Donner Carnet' }).click();
  await box.getByText('Déjà donné').waitFor();
  await shot(page, 'give-tool');
  await page.keyboard.press('Escape');
  const write = page.getByRole('combobox', { name: 'Écrire dans Carnet' });
  expect(await write.inputValue()).toBe('ask');
  await write.selectOption({ label: 'jamais' });
  await until(async () => (await service()).modes[nora]?.writes === 'never');
  await write.selectOption({ label: 'seul' });
  await until(async () => (await service()).modes[nora]?.writes === 'alone');
  // Settled for one tool in Connections: said here, and never passed.
  await s.world.call(ada.jar, 'PATCH', `${c.api}/tools/${id}`, { rights: { add_note: 'never' } });
  await page.reload();
  await page.getByText(/1 outil réglé à part/).waitFor();
  await shot(page, 'tools');
  await page.getByRole('button', { name: 'Reprendre Carnet' }).click();
  await page.getByText('Aucun service relié.').waitFor();
  expect((await service()).agents).toEqual([]);

  const { teams } = (await ada.get(`${c.api}/work`)).body;
  await page.goto(`${s.world.url}${c.at}/teams/${teams[0].id}?show=about`);
  await page.getByRole('button', { name: 'Donner un outil' }).click();
  await page.getByRole('button', { name: 'Donner Carnet' }).click();
  await page.keyboard.press('Escape');
  await page.getByText('Donné à Accueil').waitFor();
  await shot(page, 'team-tool');
  await page.goto(at('sheet'));
  await page.getByText('De l’équipe Accueil').waitFor();
  expect(await page.getByRole('button', { name: 'Reprendre Carnet' }).count()).toBe(0);
});

test('9. who did not connect it does not give it; who does not manage reads the sheet', async () => {
  const his = await s.open(`${c.at}/agents/${nora}?show=sheet`, { as: bob });
  const tools = his.getByRole('listitem').filter({ hasText: 'Carnet' });
  await tools.getByText('jamais').or(tools.getByText('seul')).first().waitFor();
  expect(await tools.getByRole('combobox').count()).toBe(0);
  await his.getByRole('button', { name: 'Donner un outil' }).click();
  await his.getByText('Relié par ada, qui seul peut le donner').waitFor();
  expect(await his.getByRole('button', { name: 'Donner Carnet' }).count()).toBe(0);
  await his.keyboard.press('Escape');
  for (const name of ['Modifier', 'Changer ce qu’il peut faire', 'Supprimer', 'Nom et rôle'])
    expect(await his.getByRole('button', { name, exact: true }).count(), name).toBe(0);
  await his.goto(at('way'));
  await his.getByRole('heading', { name: 'Outils' }).waitFor();
  expect(await his.getByRole('button', { name: 'Enregistrer' }).count()).toBe(0);
});

test('10. every face fits, on a desk, a tablet and a phone, in both languages, light and dark', async () => {
  const phone = await s.open(`${c.at}/agents/${nora}?show=sheet`, {
    as: ada,
    size: PHONE,
    lang: 'en',
    theme: 'dark',
  });
  await phone.getByRole('heading', { name: 'Tools' }).waitFor();
  for (const show of ['sheet', 'way', 'activity']) {
    await page.goto(at(show));
    await phone.goto(at(show));
    await phone.getByRole('group', { name: 'Nora' }).waitFor();
    for (const [p, sizes] of [
      [page, [DESK, { width: 1024, height: 850 }]],
      [phone, [PHONE]],
    ] as const)
      for (const size of sizes) {
        await p.setViewportSize(size);
        await p.waitForTimeout(200);
        expect(
          await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
          `${show} ${size.width}`,
        ).toBeLessThanOrEqual(0);
        await shot(p, `${show}-${size.width}`);
        if (size === PHONE && shots)
          await p
            .locator('.sc')
            .evaluate((e) => e.scrollTo(0, 700))
            .then(() => shot(p, `${show}-390-b`));
      }
  }
  await phone.goto(`${s.world.url}${c.at}/agents/${nora}`);
  await phone.getByRole('group', { name: 'Nora' }).waitFor();
  await shot(phone, 'talk-390');
});
