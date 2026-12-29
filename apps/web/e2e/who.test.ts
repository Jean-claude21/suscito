import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { fakeReader } from '../../server/test/reader.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let bob: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let hers: Page;
let his: Page;
let talk: string;
const ids: Record<string, string> = {};
const fake = fakeReader();
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
const log = (p: Page) => p.getByRole('log');
const write = async (p: Page, text: string) => {
  await p.getByRole('textbox', { name: 'Écrire à Commande du parc' }).fill(text);
  await p.keyboard.press('Enter');
};

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage({ reader: fake.reader });
  ada = await s.world.person('ada', 'fr');
  bob = await s.world.person('bob', 'fr');
  c = await s.company(ada);
  await s.world.join(c.api, ada, bob, 'member');
  await s.world.machine(ada);
  const hire = async (name: string, role: string, skill?: string) => {
    ids[name] = (await ada.post(`${c.api}/agents`, { definition: { name, role } })).body.id;
    if (skill)
      await ada.post(`${c.api}/skills`, { name: skill, text: skill, to: `agent:${ids[name]}` });
  };
  await hire('Lina', 'Dessins', 'Dessiner un meuble');
  await hire('Otto', 'Prix', 'Chiffrer une demande');
  await hire('Iris', 'Factures');
  const agent = (name: string) => ({ kind: 'agent', id: ids[name] });
  await ada.post(`${c.api}/teams`, {
    definition: {
      name: 'Comptes',
      members: [agent('Iris')],
      roles: [{ id: crypto.randomUUID(), name: 'Facturation', who: ids.Iris }],
    },
  });
  talk = (
    await ada.post(`${c.api}/talks`, {
      with: [{ kind: 'person', id: bob.id }, agent('Lina'), agent('Otto')],
      title: 'Commande du parc',
      group: true,
    })
  ).body.id;
  [hers, his] = await Promise.all([
    s.open(`${c.at}/talks/${talk}`, { as: ada }),
    s.open(`${c.at}/talks/${talk}`, { as: bob }),
  ]);
}, 60_000);
afterAll(async () => {
  if (shots) await s.see(shots, 'who');
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('1. before it leaves, one reads who will answer', async () => {
  const box = hers.getByRole('textbox', { name: 'Écrire à Commande du parc' });
  await hers.getByText('L’agent qui sait répond. @ pour choisir.').waitFor();
  await box.fill('@Otto combien ?');
  await hers.getByText('Otto répondra, sans réveiller les autres.').waitFor();
  await box.fill('@Otto @Lina une idée ?');
  await hers.getByText(/(Otto, Lina|Lina, Otto) répondront, sans réveiller les autres\./).waitFor();
  await box.fill('@bob tu viens ?');
  await hers.getByText('Pour bob. Aucun agent n’est réveillé.').waitFor();
  await box.fill('@équipe où en est-on ?');
  await hers.getByText('Répondront : Lina, Otto.').waitFor();
  await shot(hers, 'hint');
  await box.fill('');
});

test('2 and 3. one answers and says why; between people, nobody wakes', async () => {
  fake.state.slow = 2500;
  await write(hers, 'for: chiffrer, une table de 180 par 90');
  await hers.getByText('Suscito cherche qui peut répondre').waitFor();
  await shot(hers, 'sorting');
  fake.state.slow = 0;
  for (const p of [hers, his])
    await p.getByText('A répondu grâce à sa compétence « Chiffrer une demande »').waitFor();
  await shot(hers, 'why');

  await write(his, 'hello, je suis là à 15 h');
  await his.getByText('Aucun agent réveillé.').waitFor();
  await shot(his, 'quiet');
  expect(await hers.getByText('Aucun agent réveillé.').count()).toBe(0);
  await his.getByRole('button', { name: 'Demander à Lina' }).click();
  await his.getByText('Répond parce qu’on le lui a demandé').waitFor();
});

test('4 and 5. several can, or one elsewhere: a person chooses, and all see it', async () => {
  await write(hers, 'for: dessins, for: prix, un banc avec son prix');
  for (const p of [hers, his])
    await p.getByRole('heading', { name: 'Plusieurs agents peuvent répondre' }).waitFor();
  await shot(hers, 'choose');
  await his.getByRole('button', { name: /^Lina/ }).last().click();
  await hers.getByText('A répondu grâce à son rôle « Dessins »').waitFor();
  expect(await hers.getByRole('heading', { name: /Plusieurs agents/ }).count()).toBe(0);

  await write(hers, 'for: factures, qui n’a pas payé ?');
  const card = hers.getByRole('region', { name: 'Aucun agent d’ici n’a reçu de quoi répondre' });
  await card.getByText('son rôle « Factures », Comptes').waitFor();
  await card.getByRole('button', { name: 'Laisser Lina répondre' }).waitFor();
  await shot(hers, 'elsewhere');
  await card.getByRole('button', { name: /^Iris/ }).click();
  await hers.getByText('A répondu grâce à son rôle « Factures »').waitFor();
  await hers.getByText('4 participants, eux seuls peuvent lire').waitFor();
});

test('6 and 7. nobody knows: the agent of the group, that one chooses', async () => {
  await hers.goto(`${s.world.url}${c.at}/talks/${talk}?beside=about`);
  const beside = hers.getByRole('complementary', { name: 'À côté' });
  await beside.getByLabel('Agent du groupe').selectOption({ label: 'Otto' });
  await beside.getByText('Chiffrer une demande').waitFor();
  await write(hers, 'Quelle assurance pour le camion ?');
  await hers.getByText('Répond comme agent du groupe').waitFor();
  await shot(hers, 'lead');
  await beside
    .getByLabel('Agent du groupe')
    .selectOption({ label: 'Personne, sauf si on le nomme' });
  await hers.getByText('Les agents ne lisent que si on les nomme.').first().waitFor();
  const before = fake.state.read;
  await write(hers, 'Et pour la remorque ?');
  await log(hers).getByText('Et pour la remorque ?').waitFor();
  expect(fake.state.read).toBe(before);
  await beside.getByLabel('Agent du groupe').selectOption({ label: 'Lina' });
});

test('11. on a phone, in the dark, in English', async () => {
  const phone = await s.open(`${c.at}/talks/${talk}`, {
    as: ada,
    size: PHONE,
    theme: 'dark',
    lang: 'en',
  });
  await phone
    .getByRole('textbox', { name: 'Write to Commande du parc' })
    .fill('for: dessins, for: prix');
  await phone.getByRole('button', { name: 'Send' }).tap();
  await phone.getByRole('heading', { name: 'Several agents can answer' }).waitFor();
  await shot(phone, 'phone-choose');
  await phone.getByRole('button', { name: /^Otto/ }).last().tap();
  await phone.getByText('Answered thanks to its role “Prix”').waitFor();
  await shot(phone, 'phone-why');
  await phone.goto(`${s.world.url}${c.at}/talks/${talk}?beside=about`);
  await phone.getByLabel('Agent of the group').waitFor();
  await shot(phone, 'phone-about');
  const wide = await phone.evaluate(() => document.documentElement.scrollWidth);
  expect(wide).toBeLessThanOrEqual(PHONE.width);
});
