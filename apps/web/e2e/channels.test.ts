import { mkdir } from 'node:fs/promises';
import { inSystem } from '@kete/core';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let bob: Person;
let eve: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let hers: Page;
let his: Page;
let team: string;
/** The channel most of it happens in. */
let aubry: string;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
const log = (p: Page, name = 'Conversation') => p.getByRole('log', { name });
const second = (p: Page) => p.locator('#second');
const talkOf = (p: Page) => new URL(p.url()).pathname.split('/').at(-1)!;
const write = async (p: Page, to: string, text: string) => {
  await p.getByRole('textbox', { name: `Écrire à ${to}` }).fill(text);
  await p.keyboard.press('Enter');
  await log(p).getByText(text).waitFor();
};
/** A gesture on the message that says this. */
async function gesture(p: Page, text: string, name: string) {
  const said = log(p).locator('.cv-i', { hasText: text }).first();
  await said.hover();
  if (!name.includes('pingler')) return said.getByRole('button', { name, exact: true }).click();
  await said.getByRole('button', { name: 'Autres gestes' }).click();
  await p.getByRole('menuitem', { name, exact: true }).click();
}
const thread = (p: Page) => p.getByRole('complementary', { name: 'Fil' });

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  bob = await s.world.person('bob', 'fr');
  eve = await s.world.person('eve', 'fr');
  c = await s.company(ada);
  await s.world.join(c.api, ada, bob, 'member');
  await s.world.machine(ada);
  const { agents } = (await ada.get(`${c.api}/work`)).body;
  const nora = agents.find((a: { definition: { name: string } }) => a.definition.name === 'Nora');
  const members = [
    { kind: 'person', id: ada.id },
    { kind: 'person', id: bob.id },
    { kind: 'agent', id: nora.id },
  ];
  team = (await ada.post(`${c.api}/teams`, { definition: { name: 'Atelier', members } })).body.id;
  await ada.post(`${c.api}/projects`, {
    definition: {
      name: 'Salon de printemps',
      objective: { text: 'Rencontrer vingt clients' },
      members: members.slice(0, 2),
    },
  });
  [hers, his] = await Promise.all([
    s.open(`${c.at}/talks`, { as: ada }),
    s.open(`${c.at}/talks`, { as: bob }),
  ]);
}, 60_000);
afterAll(async () => {
  if (shots) await s.see(shots, 'channels');
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('1. a channel is opened under a team, and its members see it at once', async () => {
  await second(hers).getByRole('button', { name: 'Groupes' }).click();
  await second(hers).getByRole('button', { name: 'Nouveau canal' }).last().click();
  const form = hers.getByRole('dialog');
  await form.getByLabel('Nom', { exact: true }).fill('Commande Aubry');
  await form.getByLabel('De quoi on y parle').fill('De la commande à la pose');
  expect(await form.getByLabel('Équipe ou projet').inputValue()).toBe(`team:${team}`);
  // Those of the team are in it already.
  expect(await form.getByRole('button', { name: 'bob', exact: true }).count()).toBe(0);
  await shot(hers, 'new');
  await form.getByRole('button', { name: 'Créer' }).click();
  await hers.getByRole('heading', { level: 1, name: 'Commande Aubry' }).waitFor();
  await hers.waitForURL(/\/talks\/[0-9a-f-]{36}/);
  aubry = talkOf(hers);
  await second(his)
    .getByRole('button', { name: /^Groupes/ })
    .click();
  await second(his).getByRole('link', { name: 'Commande Aubry' }).click();
  await his.getByRole('heading', { level: 1, name: 'Commande Aubry' }).waitFor();
  await his.getByText('De la commande à la pose').first().waitFor();

  await second(hers).getByRole('button', { name: 'Nouveau canal' }).last().click();
  await form.getByLabel('Nom', { exact: true }).fill('commande aubry');
  await form.getByRole('button', { name: 'Créer' }).click();
  await form.getByRole('alert').waitFor();
  expect(s.complaints.splice(0)).toEqual([expect.stringContaining('409')]);
  await hers.keyboard.press('Escape');
});

test('2. a private channel is unknown to whoever is not in it, the owner too', async () => {
  await second(his).getByRole('button', { name: 'Nouveau canal' }).last().click();
  const form = his.getByRole('dialog');
  await form.getByRole('button', { name: 'Privé' }).click();
  await form.getByText('Même l’administration ne sait pas qu’il existe.').waitFor();
  expect(await form.getByRole('button', { name: 'Annonces' }).count()).toBe(0);
  await form.getByLabel('Nom', { exact: true }).fill('Surprise');
  await form.getByRole('button', { name: 'Créer' }).click();
  await his.getByRole('heading', { level: 1, name: 'Surprise' }).waitFor();
  const page = await s.open(new URL(his.url()).pathname, { as: ada });
  await page.getByRole('alert').first().waitFor();
  expect(await page.getByText('Surprise').count()).toBe(0);
  await page.close();
  // The refusal is what is asked for here.
  expect(s.complaints.splice(0).filter((line) => !line.includes('404'))).toEqual([]);
});

test('3. announcements: whoever arrives reads, only the chosen publish, a thread is for all', async () => {
  await second(hers).getByRole('button', { name: 'Nouveau canal' }).last().click();
  const form = hers.getByRole('dialog');
  await form.getByRole('button', { name: 'Annonces' }).click();
  await form.getByLabel('Nom', { exact: true }).fill('Nouvelles de l’atelier');
  await shot(hers, 'new-news');
  await form.getByRole('button', { name: 'Créer' }).click();
  await hers.getByRole('heading', { level: 1, name: 'Nouvelles de l’atelier' }).waitFor();
  await s.world.join(c.api, ada, eve, 'member');
  const news = talkOf(hers);
  await write(hers, 'Nouvelles de l’atelier', '@Nora l’atelier ferme vendredi à midi.');
  const page = await s.open(`${c.at}/talks/${news}`, { as: eve });
  await log(page).getByText('l’atelier ferme vendredi').waitFor();
  await page.getByText('Quelques-uns publient ici.').waitFor();
  expect(await page.getByRole('textbox').count()).toBe(0);
  await gesture(page, 'ferme vendredi', 'Répondre dans le fil');
  await thread(page).getByRole('textbox').fill('Et samedi ?');
  await page.keyboard.press('Enter');
  await thread(page).locator('.said', { hasText: 'Et samedi ?' }).waitFor();
  await shot(page, 'news-reader');
  await hers.getByRole('button', { name: /1 réponse/ }).waitFor();
  const { runs } = (await ada.get(`${c.api}/cases/${news}`)).body;
  expect(runs).toEqual([]);
  await page.close();
});

test('4. a project has its talk', async () => {
  await second(hers).getByRole('link', { name: 'Salon de printemps' }).click();
  await write(hers, 'Salon de printemps', 'Le stand est réservé.');
  await second(his)
    .getByRole('link', { name: /^Salon de printemps/ })
    .click();
  await log(his).getByText('Le stand est réservé.').waitFor();
  await shot(hers, 'project');
});

test('5. a thread keeps its answers, and the agent called there answers there', async () => {
  for (const p of [hers, his])
    await second(p).getByRole('link', { name: 'Commande Aubry' }).click();
  await write(hers, 'Commande Aubry', 'Le plateau fait 180 par 90, en chêne.');
  await gesture(hers, 'Le plateau fait', 'Répondre dans le fil');
  await thread(hers).getByRole('textbox').fill('@Nora combien de temps pour la pose ?');
  await hers.keyboard.press('Enter');
  await thread(hers).getByText('You said: @Nora combien de temps pour la pose ?').waitFor();
  await log(his)
    .getByRole('button', { name: /2 réponses/ })
    .waitFor();
  expect(await log(his).getByText('You said').count()).toBe(0);
  await shot(hers, 'thread');
  await log(his)
    .getByRole('button', { name: /2 réponses/ })
    .click();
  await thread(his).getByText('You said: @Nora').waitFor();
  await his.keyboard.press('Escape');
  await expect.poll(() => thread(his).count()).toBe(0);
  await thread(hers).getByRole('button', { name: 'Fermer' }).click();
});

test('6 and 7. signs and pins show on both screens', async () => {
  await gesture(his, 'Le plateau fait', 'Réagir');
  await log(his).getByRole('button', { name: '👍', exact: true }).click();
  const sign = log(hers).getByRole('button', { name: '👍 bob' });
  await sign.click();
  const both = log(his).getByRole('button', { name: /^👍 .*ada/ });
  await both.waitFor();
  expect(await both.getAttribute('aria-pressed')).toBe('true');
  await shot(his, 'sign');
  await both.click();
  await log(hers).getByRole('button', { name: '👍 ada' }).waitFor();

  await gesture(hers, 'Le plateau fait', 'Épingler ce message');
  await his.getByRole('button', { name: /Message épinglé/ }).waitFor();
  await write(his, 'Commande Aubry', 'Livraison au 12, rue des Lilas.');
  await gesture(his, 'rue des Lilas', 'Épingler ce message');
  await hers.getByRole('button', { name: '2 épinglés' }).click();
  const beside = hers.getByRole('complementary', { name: 'À côté' });
  await beside.getByRole('button', { name: /Le plateau fait/ }).waitFor();
  await shot(hers, 'pins');
  await gesture(hers, 'Le plateau fait', 'Ne plus épingler ce message');
  await expect.poll(() => his.getByRole('button', { name: '2 épinglés' }).count()).toBe(0);
});

test('8. a vote: each an opinion, then a decision that stays', async () => {
  await hers.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await hers.getByRole('menuitem', { name: 'Proposer un vote' }).click();
  const form = hers.getByRole('dialog');
  await form.getByLabel('La question').fill('Quel jour pour la pose ?');
  await form.getByLabel('Choix 1').fill('Jeudi');
  await form.getByLabel('Choix 2').fill('jeudi');
  await form.getByText('Deux choix sont identiques.').waitFor();
  await form.getByLabel('Choix 2').fill('Vendredi');
  await shot(hers, 'vote-new');
  await form.getByRole('button', { name: 'Envoyer' }).click();
  const card = (p: Page) => log(p).getByRole('region', { name: 'Quel jour pour la pose ?' });
  await card(his)
    .getByRole('button', { name: /^Vendredi/ })
    .click();
  await card(hers).getByText('1 avis. Chacun peut changer le sien.').waitFor();
  await card(hers)
    .getByRole('button', { name: /^Jeudi/ })
    .click();
  await card(his).getByText('2 avis.').waitFor();
  expect(
    await card(his)
      .getByRole('button', { name: /^Décider/ })
      .count(),
  ).toBe(0);
  await card(hers)
    .getByRole('button', { name: /^Vendredi/ })
    .click();
  await shot(hers, 'vote');
  await card(hers).getByRole('button', { name: 'Décider : Vendredi' }).click();
  await card(his).getByText('Décidé par ada : Vendredi').waitFor();
  await shot(his, 'vote-over');
});

test('9. finds what was said, however far back', async () => {
  const old = await inSystem(s.world.db, async (tx) => {
    const { rows } = await tx.query<{ id: string }>(
      `update messages set at = at - interval '3 days' where case_id = $1
       returning id, text like 'Le plateau%' as it`,
      [aubry],
    );
    await tx.query(
      `insert into messages (space_id, case_id, actor, text)
       select space_id, $1, jsonb_build_object('kind', 'person', 'id', $2::text), 'Mesure ' || n
       from cases, generate_series(1, 540) n where cases.id = $1 order by n`,
      [aubry, bob.id],
    );
    return (rows as { id: string; it: boolean }[]).find((r) => r.it)!.id;
  });
  await hers.goto(`${s.world.url}${c.at}/talks/${aubry}`);
  await log(hers).getByText('Mesure 540', { exact: true }).waitFor();
  expect(await log(hers).getByText('Le plateau fait').count()).toBe(0);
  await hers.getByRole('button', { name: 'Chercher dans cette discussion' }).click();
  await hers.getByRole('searchbox').fill('CHENE');
  const found = hers.getByRole('button', { name: /Le plateau fait/ });
  await found.waitFor();
  await shot(hers, 'find');
  await found.click();
  await log(hers).locator(`[data-said="${old}"].shown`).waitFor();
  await shot(hers, 'found');

  await hers.keyboard.press('Control+k');
  const search = hers.getByRole('dialog');
  await search.getByRole('combobox').fill('lilas');
  await search.getByRole('option', { name: /rue des Lilas.*Commande Aubry/ }).waitFor();
  await shot(hers, 'everywhere');
  await hers.keyboard.press('Enter');
  await log(hers).locator('.shown', { hasText: 'rue des Lilas' }).waitFor();
});

test('10. what is new is below a line, until one comes back', async () => {
  await second(his).getByRole('link', { name: 'Atelier', exact: true }).click();
  await write(his, 'Atelier', 'Bonjour à tous');
  // She leaves once it is kept that she read it: else all of it would still be new.
  const kept = hers.waitForResponse((r) => r.url().endsWith('/seen') && r.ok());
  await second(hers)
    .getByRole('link', { name: /^Atelier/ })
    .click();
  await log(hers).getByText('Bonjour à tous').waitFor();
  await kept;
  await second(hers).getByRole('link', { name: 'Salon de printemps' }).click();
  await hers.getByRole('heading', { level: 1, name: 'Salon de printemps' }).waitFor();
  await write(his, 'Atelier', 'La scie est réparée.');
  // The network is slow: what she had read before is on the screen, and this is not yet.
  const slow = /\/cases\/[0-9a-f-]+$/;
  await hers.route(slow, async (route) => {
    await new Promise((done) => setTimeout(done, 800));
    await route.continue();
  });
  await second(hers)
    .getByRole('link', { name: /^Atelier.*1/ })
    .click();
  await log(hers).getByText('Nouveaux messages').waitFor();
  await hers.unrouteAll({ behavior: 'wait' });
  await shot(hers, 'fresh');
  await second(hers).getByRole('link', { name: 'Salon de printemps' }).click();
  await hers.getByRole('heading', { level: 1, name: 'Salon de printemps' }).waitFor();
  await second(hers).getByRole('link', { name: 'Atelier', exact: true }).click();
  await log(hers).getByText('La scie est réparée.').waitFor();
  expect(await log(hers).getByText('Nouveaux messages').count()).toBe(0);
});

test('archived, a channel leaves the bar; it is found, read, and opened again', async () => {
  await hers.goto(`${s.world.url}${c.at}/talks/${aubry}?beside=about`);
  const beside = hers.getByRole('complementary', { name: 'À côté' });
  await beside.getByText('Agent du groupe').waitFor();
  await shot(hers, 'about');
  await beside.getByRole('button', { name: 'Archiver' }).click();
  await hers.getByRole('dialog').getByRole('button', { name: 'Archiver' }).click();
  await hers.getByText('Ce canal est archivé.').waitFor();
  await expect
    .poll(() => second(his).getByRole('link', { name: 'Commande Aubry' }).count())
    .toBe(0);
  await his.keyboard.press('Control+k');
  await his.getByRole('combobox').fill('aubry');
  await his
    .getByRole('option', { name: /^Commande Aubry/ })
    .first()
    .click();
  await his.getByText('Ce canal est archivé.').waitFor();
  await his.getByRole('button', { name: 'Le rouvrir' }).click();
  await second(hers).getByRole('link', { name: 'Commande Aubry' }).waitFor();
});

test('12. on a phone and a tablet, in the dark, in English', async () => {
  const at = `${c.at}/talks/${aubry}`;
  const phone = await s.open(`${c.at}/talks`, { as: ada, size: PHONE, theme: 'dark', lang: 'en' });
  await second(phone).getByRole('link', { name: 'Commande Aubry' }).waitFor();
  await shot(phone, 'phone-list');
  await second(phone).getByRole('link', { name: 'Commande Aubry' }).tap();
  const said = log(phone).locator('.cv-i', { hasText: 'Mesure 540' });
  await said.getByText('Mesure 540').tap();
  await said.getByRole('button', { name: 'Reply in thread' }).tap();
  await phone.getByRole('textbox', { name: 'Reply in thread' }).fill('All good');
  await phone
    .getByRole('complementary', { name: 'Thread' })
    .getByRole('button', { name: 'Send' })
    .tap();
  await log(phone, 'Thread').getByText('All good').waitFor();
  await shot(phone, 'phone-thread');
  await phone.goto(s.world.url + at);
  await log(phone)
    .getByRole('button', { name: /1 reply/ })
    .waitFor();
  await shot(phone, 'phone-talk');
  const wide = await phone.evaluate(() => document.documentElement.scrollWidth);
  expect(wide).toBeLessThanOrEqual(PHONE.width);
  const size = { width: 1024, height: 768 };
  const tablet = await s.open(`${at}?beside=talk`, { as: ada, size, theme: 'dark' });
  await tablet.getByRole('complementary', { name: 'À côté' }).waitFor();
  await shot(tablet, 'tablet');
});
