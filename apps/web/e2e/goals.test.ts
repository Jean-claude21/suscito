import { mkdir } from 'node:fs/promises';
import { inSpace } from '@kete/core';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fakeReader } from '../../server/test/reader.ts';
import { firm, fits, shot, tasks } from './firm.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let bea: Person;
let cyd: Person;
let dan: Person;
let f: Awaited<ReturnType<typeof firm>>;
let records: string[];
let team: string;
let agent: string;
let other: string;
let project: string;
let page: Page;
let hers: Page;
const ids: Record<string, string> = {};
const day = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toLocaleDateString('sv', { timeZone: 'Europe/Paris' });
const at = (path: string) => `${f.at}/objectives${path}`;
const to = async (p: Page, path: string) => {
  await p.goto(s.world.url + path);
  await p.locator('h1').first().waitFor();
};
const title = (p: Page, name: string | RegExp) =>
  p.getByRole('heading', { level: 1, name }).waitFor();
const done = (n: number) =>
  ada.post(`${f.api}/changes`, {
    ops: [{ kind: 'record.update', record: records[n], values: { step: 'Fait' } }],
  });
const save = async (name: string, place: object, more: object) => {
  const { status, body } = await ada.post(`${f.api}/goals`, {
    place,
    definition: { start: day(-40), by: day(50), from: 0, owner: bea.id, unit: '', ...more },
  });
  expect(status, JSON.stringify(body)).toBe(201);
  ids[name] = body.id;
  return body.id as string;
};
/** What was read on the days before. */
const past = (goal: string, values: number[], every = 5) =>
  inSpace(s.world.db, f.id, async (tx) => {
    for (const [i, value] of values.entries())
      await tx.query(
        `insert into goal_points (goal_id, space_id, day, value) values ($1, kete_space(), $2, $3)
         on conflict (goal_id, day) do update set value = excluded.value`,
        [goal, day(-(values.length - i) * every), value],
      );
  });

beforeAll(async () => {
  if (process.env.SHOTS) await mkdir(process.env.SHOTS, { recursive: true });
  s = await createStage({ reader: fakeReader().reader });
  [ada, bea, cyd, dan] = (await Promise.all(
    ['Ada Kossi', 'Bea Lenoir', 'Cyd Martin', 'Dan Roy'].map((n) => named(n)),
  )) as [Person, Person, Person, Person];
  f = await firm(s, ada, ['projects']);
  for (const who of [bea, cyd, dan]) await s.world.join(f.api, ada, who, 'member');
  records = await tasks(f, ada.id);
  const agents = (await ada.get(`${f.api}/work`)).body.agents;
  agent = agents[0].id;
  const make = async (definition: object) =>
    (await ada.post(`${f.api}/teams`, { definition })).body.id as string;
  const person = (p: Person) => ({ kind: 'person', id: p.id });
  team = await make({
    name: 'Ouverture',
    purpose: 'Ouvrir la boutique à temps, et bien.',
    lead: bea.id,
    members: [person(bea), person(cyd), { kind: 'agent', id: agents[0].id }],
    objective: { text: 'Finir six tâches', now: 2, target: 6, unit: 'tâches', by: day(50) },
  });
  other = await make({ name: 'Accueil', lead: null, members: [person(dan)] });
  project = (
    await ada.post(`${f.api}/projects`, {
      definition: {
        name: 'La fête d’ouverture',
        objective: { text: 'Réunir le quartier', target: 80, now: 12, unit: 'inscrits' },
        members: [{ ...person(cyd), part: 'Prépare la salle' }],
        lead: cyd.id,
      },
    })
  ).body.id;
  const tasksTable = f.model('Tâches du projet');
  const finished = [{ field: 'step', is: 'any', value: ['Fait'] }];
  const inTeam = { kind: 'team', id: team };
  await save('share', inTeam, {
    text: 'Neuf tâches sur dix terminées',
    target: 90,
    unit: '%',
    count: { model: tasksTable, of: 'share', good: finished },
    lever: { text: 'Fermer deux tâches chaque semaine' },
    guard: { text: 'Pas plus de deux retards', bound: 2, unit: 'retards', side: 'most' },
  });
  await past(ids.share!, [5, 10, 12, 18, 22, 24, 25]);
  await save(
    'bold',
    { kind: 'team', id: other },
    {
      text: 'Répondre à chaque visiteur en moins de cinq minutes',
      kind: 'bold',
      side: 'most',
      from: 12,
      target: 5,
      unit: 'minutes',
      owner: ada.id,
    },
  );
  await past(ids.bold!, [12, 11, 9.5, 8.4, 8]);
  await ada.put(`${f.api}/goals/${ids.bold}/figure`, { part: 'goal', value: 7.6 });
  page = await s.open(at(''), { as: ada });
  hers = await s.open(at(''), { as: cyd });
}, 120_000);
const named = async (name: string) => s.world.person(name.replace(' ', '.'), 'fr');
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'left');
  await s.stop();
  expect(s.complaints).toEqual([]);
});

describe('objectives', () => {
  it('1. a record changes, and the figure moves on a page already open', async () => {
    await page.locator('.gl-row').first().waitFor();
    await shot(page, 'list');
    await fits(page);
    await page.getByRole('link', { name: /Neuf tâches sur dix/ }).click();
    await page.getByRole('button', { name: /^25\s%, voir/ }).waitFor();
    await done(0);
    await page.getByRole('button', { name: /^37,5\s%, voir/ }).waitFor();
    expect(await page.locator('.gl-c .real').getAttribute('d')).toMatch(/L/);
    await shot(page, 'one');
    await fits(page);
  });

  it('2. where it comes from: counted, not counted and why; closed to who does not see the table', async () => {
    await page.getByRole('button', { name: 'D’où vient ce chiffre ?' }).click();
    const box = page.getByRole('dialog');
    await box.getByText('3 fiches sur 8').waitFor();
    expect(await box.locator('.line').count()).toBe(8);
    await box
      .getByText(/Il faudrait\s: Étape .*Fait/)
      .first()
      .waitFor();
    await shot(page, 'counted');
    await fits(page);
    await box.getByRole('link', { name: /Choisir l’enseigne/ }).click();
    await title(page, 'Choisir l’enseigne');
    const closed = {
      who: { kind: 'one', id: cyd.id },
      page: f.model('Tâches du projet'),
      level: 'none',
    };
    expect((await ada.put(`${f.api}/rights`, closed)).status).toBeLessThan(300);
    await to(hers, at(`/${ids.share}`));
    await hers.getByRole('button', { name: 'D’où vient ce chiffre ?' }).click();
    await hers.getByText('ces fiches ne vous sont pas ouvertes').waitFor();
    expect(await hers.getByRole('dialog').locator('.line').count()).toBe(0);
    await hers.keyboard.press('Escape');
  });

  it('5. an ambition well under way; a limit passed comes first', async () => {
    await to(page, at(`/${ids.bold}`));
    await page.getByText('À surveiller').or(page.getByText('En bonne voie')).first().waitFor();
    await shot(page, 'bold');
    await ada.put(`${f.api}/goals/${ids.share}/figure`, { part: 'guard', value: 3 });
    await to(page, at(''));
    await page.getByText('Limite dépassée : Neuf tâches sur dix terminées').waitFor();
    await shot(page, 'limit');
    await ada.put(`${f.api}/goals/${ids.share}/figure`, { part: 'guard', value: 1 });
    await page.getByText('Limite dépassée').first().waitFor({ state: 'detached' });
  });

  it('6. by hand: who and when', async () => {
    await to(page, at(`/${ids.bold}`));
    await page.getByRole('button', { name: /^Écrit par/ }).click();
    await page.getByLabel(/Aujourd’hui, en minutes/).fill('7,2');
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByRole('button', { name: /^7,2 minutes/ }).waitFor();
    // Below it, one reads and does not write.
    await to(hers, at(`/${ids.share}`));
    await hers.getByRole('button', { name: /Aujourd’hui : 1 retards/ }).click();
    expect(await hers.getByRole('dialog').getByRole('textbox').count()).toBe(0);
    await hers.keyboard.press('Escape');
  });

  it('12. the sentence of a team becomes a goal that counts', async () => {
    await to(page, `${f.at}/teams/${team}?show=about`);
    await page.getByText('Finir six tâches').waitFor();
    await shot(page, 'team-old');
    await page.getByRole('link', { name: 'Suivre cet objectif' }).click();
    await title(page, 'Nouvel objectif');
    expect(await page.getByLabel('Ce que l’on veut atteindre').inputValue()).toBe(
      'Finir six tâches',
    );
    await page.getByLabel('Compté dans').first().selectOption({ label: 'Tâches du projet' });
    const only = page.getByRole('group', { name: 'Seulement les fiches où' });
    await only.getByRole('button', { name: 'Ajouter une condition' }).click();
    await only.getByLabel('Champ').selectOption({ label: 'Étape' });
    await only.getByRole('button', { name: 'Fait' }).click();
    await page.locator('.gl-pre').getByText('3 fiches de « Tâches du projet » sur 8.').waitFor();
    await shot(page, 'form');
    await fits(page);
    await page.getByRole('button', { name: 'Créer l’objectif' }).click();
    await title(page, 'Finir six tâches');
    await to(page, `${f.at}/teams/${team}?show=about`);
    await page.locator('.gl-row', { hasText: 'Finir six tâches' }).waitFor();
    expect(await page.getByRole('link', { name: 'Suivre cet objectif' }).count()).toBe(0);
    await shot(page, 'team');
    await fits(page);
  });

  it('7 and 13. from a sentence; what is missing is said; a fourth asks which one waits', async () => {
    await to(page, at('/new'));
    await shot(page, 'say');
    await fits(page);
    await page
      .getByLabel('Que voulez-vous atteindre, et pour quand ?')
      .fill(`Tâches du projet: 7 tâches finies avant le ${day(30)}`);
    await page.getByRole('button', { name: 'Proposer un objectif' }).click();
    await page.locator('.gl-pre').getByText('3 fiches').waitFor();
    expect(await page.getByLabel('À atteindre', { exact: true }).last().inputValue()).toBe('7');
    await page.getByLabel('Équipe ou projet').selectOption({ label: 'Ouverture' });
    await page.getByLabel('À atteindre', { exact: true }).last().fill('');
    await page.getByLabel('Pour le', { exact: true }).fill(day(-2));
    await page.getByRole('button', { name: 'Créer l’objectif' }).click();
    const wrong = page.getByRole('alert');
    await wrong.getByText('Donnez un nombre à atteindre').waitFor();
    await wrong.getByText('Choisissez une date à venir').waitFor();
    await shot(page, 'missing');
    await page.getByLabel('À atteindre', { exact: true }).last().fill('7');
    await page.getByLabel('Pour le', { exact: true }).fill(day(30));
    await page.getByRole('button', { name: 'Créer l’objectif' }).click();
    await title(page, /7 tâches finies/);

    await to(page, `${at('/new')}?in=team:${team}`);
    await page.getByRole('button', { name: 'Écrire sans aide' }).click();
    await page.getByLabel('Ce que l’on veut atteindre').fill('Être sept à l’ouverture');
    await page.getByLabel('À atteindre', { exact: true }).last().fill('7');
    await page.getByLabel('Compté en').first().fill('personnes');
    await page.getByLabel('Pour le', { exact: true }).fill(day(30));
    await page.getByRole('button', { name: 'Créer l’objectif' }).click();
    const box = page.getByRole('dialog');
    await box.getByText('Trois objectifs').waitFor();
    expect(await box.locator('.line').count()).toBe(3);
    await shot(page, 'fourth');
    await fits(page);
    await box.getByRole('button', { name: /7 tâches finies/ }).click();
    await title(page, 'Être sept à l’ouverture');
    await to(page, at(''));
    await page.getByRole('heading', { name: 'En pause' }).waitFor();
  });

  it('8. one answers, who leads answers back; the first page of the day shows both', async () => {
    await to(hers, `${f.at}/today`);
    await hers.getByRole('heading', { name: 'À quoi sert votre travail' }).waitFor();
    await hers.getByText('Ce que vous pouvez faire : Fermer deux tâches').waitFor();
    await shot(hers, 'today-member');
    await fits(hers);
    await hers.getByRole('link', { name: /Neuf tâches sur dix/ }).click();
    await hers.getByRole('button', { name: 'Répondre' }).click();
    await hers.getByLabel('Possible à une condition').check();
    expect(
      await hers.getByRole('dialog').getByRole('button', { name: 'Envoyer' }).isDisabled(),
    ).toBe(true);
    await hers.getByLabel('Pourquoi').fill('Avec une personne de plus le jeudi');
    await shot(hers, 'answer');
    await hers.getByRole('dialog').getByRole('button', { name: 'Envoyer' }).click();
    await hers.getByText('Avec une personne de plus le jeudi').waitFor();

    const lead = await s.open(`${f.at}/today`, { as: bea });
    await lead.getByText(/répond à «\sNeuf tâches/).waitFor();
    await shot(lead, 'today-lead');
    await fits(lead);
    await lead.locator('.gl-d').getByRole('button', { name: 'Répondre' }).first().click();
    await lead.getByLabel('Votre réponse').fill('Dan vous rejoint jeudi.');
    await shot(lead, 'answer-back');
    await fits(lead);
    await lead.getByRole('dialog').getByRole('button', { name: 'Envoyer' }).click();
    await lead.getByText(/répond à «\sNeuf tâches/).waitFor({ state: 'detached' });
    await hers.getByText('Dan vous rejoint jeudi.').waitFor();
    await shot(hers, 'said');
    await lead.context().close();
    // Beside whom one writes to: what they answer for; of an agent, what its teams want.
    await to(page, `${f.at}/people/${bea.id}?beside=about`);
    await page.getByRole('heading', { name: 'Répond de' }).waitFor();
    await shot(page, 'person');
    await to(page, `${f.at}/agents/${agent}?show=sheet`);
    await page.getByRole('heading', { name: 'Ce qu’il aide à atteindre' }).waitFor();
    await shot(page, 'agent');
  });

  it('9. closed to another team: neither in the list, nor by its address', async () => {
    const his = await s.open(at(''), { as: dan });
    await his.getByText('Répondre à chaque visiteur').first().waitFor();
    expect(await his.getByText('Neuf tâches').count()).toBe(0);
    s.complaints.splice(0);
    await to(his, at(`/${ids.share}`));
    await his.getByText('Cet objectif n’existe plus, ou il ne vous est pas ouvert.').waitFor();
    await to(his, `${f.at}/teams/${team}?show=about`);
    await title(his, 'Ouverture');
    expect(await his.getByText('Neuf tâches').count()).toBe(0);
    await his.context().close();
  });

  it('14. a project leads to its pages, those open to whoever looks', async () => {
    await to(page, `${f.at}/projects/${project}`);
    await page.getByRole('button', { name: 'Choisir les pages' }).click();
    const box = page.getByRole('dialog');
    await box.getByLabel('Tâches', { exact: true }).check();
    await box.getByLabel('Projets', { exact: true }).check();
    await shot(page, 'pick-pages');
    await box.getByRole('button', { name: 'Enregistrer' }).click();
    const pages = page.locator('.part', { hasText: 'Pages utiles au projet' }).getByRole('link');
    await pages.nth(1).waitFor();
    await page.getByRole('link', { name: 'Suivre cet objectif' }).click();
    await page.getByRole('button', { name: 'Créer l’objectif' }).click();
    // It has no day yet.
    await page.getByRole('alert').getByText('Choisissez une date à venir').waitFor();
    await page.getByLabel('Pour le', { exact: true }).fill(day(40));
    await page.getByRole('button', { name: 'Créer l’objectif' }).click();
    await title(page, 'Réunir le quartier');
    await page.getByRole('button', { name: /^12 inscrits/ }).waitFor();
    await to(page, `${f.at}/projects/${project}`);
    await page.locator('.gl-row').waitFor();
    await shot(page, 'project');
    await fits(page);
    await to(hers, `${f.at}/projects/${project}`);
    const open = hers.locator('.part', { hasText: 'Pages utiles au projet' }).getByRole('link');
    await open.first().waitFor();
    expect(await open.count()).toBe(1);
  });

  it('paused and resumed, changed, deleted; nothing is lost by a mistake', async () => {
    await to(page, at(`/${ids.bold}`));
    await page.getByRole('button', { name: 'Mettre en pause' }).click();
    await page.getByRole('button', { name: 'Reprendre' }).click();
    await page.getByRole('button', { name: 'Mettre en pause' }).waitFor();
    await page.getByRole('button', { name: 'Modifier' }).click();
    await title(page, 'Modifier l’objectif');
    expect(await page.getByLabel('Point de départ').inputValue()).toBe('12');
    await page.getByLabel('À atteindre', { exact: true }).last().fill('6');
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByText('pour 6 minutes au plus').first().waitFor();
    await page.getByRole('button', { name: 'Supprimer' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
    await title(page, 'Objectifs');
    await page.getByText('Répondre à chaque visiteur').first().waitFor({ state: 'detached' });
    await page.locator('.gl-row').first().waitFor();
  });

  it('15. in English, in the dark, on a phone, by keyboard', async () => {
    const night = await s.open(at(''), { as: ada, lang: 'en', theme: 'dark' });
    await night.locator('.gl-row').first().waitFor();
    await shot(night, 'list-dark-en');
    await night.locator('.gl-row').first().focus();
    await night.keyboard.press('Enter');
    await night.locator('.gl-fig').waitFor();
    await shot(night, 'one-dark-en');
    await night.locator('.gl-fig').focus();
    await night.keyboard.press('Enter');
    await night.getByRole('dialog').waitFor();
    await night.keyboard.press('Escape');
    await night.getByRole('dialog').waitFor({ state: 'detached' });
    await night.context().close();
    const phone = await s.open(at(''), { as: ada, size: PHONE });
    await phone.locator('.gl-row').first().waitFor();
    await shot(phone, 'list-phone');
    await phone.locator('.gl-row', { hasText: 'Neuf tâches' }).tap();
    await phone.locator('.gl-fig').waitFor();
    await shot(phone, 'one-phone');
    await to(phone, `${at('/new')}?in=team:${other}`);
    await phone.getByRole('button', { name: 'Écrire sans aide' }).tap();
    await shot(phone, 'form-phone');
    await phone.context().close();
  });
});
