import { mkdir } from 'node:fs/promises';
import { inSpace } from '@kete/core';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { firm, fits, shot, tasks } from './firm.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let bea: Person;
let cyd: Person;
let f: Awaited<ReturnType<typeof firm>>;
let agent: string;
let agentName: string;
let team: string;
let goal: string;
let share: string;
let page: Page;
const day = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toLocaleDateString('sv', { timeZone: 'Europe/Paris' });
const at = (path = '') => `${f.at}/objectives${path}`;
const to = async (p: Page, path: string) => {
  await p.goto(s.world.url + path);
  await p.locator('h1').first().waitFor();
};
const title = (p: Page, name: string | RegExp) =>
  p.getByRole('heading', { level: 1, name }).waitFor();
const save = async (who: Person, definition: object, more: object = {}) => {
  const { status, body } = await who.post(`${f.api}/bets`, {
    goal,
    definition: {
      act: 'On appelle le lendemain, avant midi',
      who: { kind: 'agent', id: agent },
      what: 'demandes qui ont une réponse',
      need: 60,
      unit: '%',
      from: { value: 30, cases: 10 },
      review: day(20),
      ...definition,
    },
    ...more,
  });
  expect(status, JSON.stringify(body)).toBe(201);
  return body.id as string;
};
/** The day it is to be judged has come. */
const due = (bet: string) =>
  inSpace(s.world.db, f.id, (tx) =>
    tx.query(
      `update bets set definition = jsonb_set(definition, '{review}', to_jsonb($2::text)) where id = $1`,
      [bet, day(0)],
    ),
  );
const figures = (bet: string, value: number, cases: number, did?: number) =>
  ada.put(`${f.api}/bets/${bet}/figures`, {
    since: { value, cases },
    ...(did !== undefined && { did }),
  });

beforeAll(async () => {
  if (process.env.SHOTS) await mkdir(process.env.SHOTS, { recursive: true });
  s = await createStage();
  [ada, bea, cyd] = (await Promise.all(
    ['Ada.Kossi', 'Bea.Lenoir', 'Cyd.Martin'].map((n) => s.world.person(n, 'fr')),
  )) as [Person, Person, Person];
  f = await firm(s, ada, ['projects']);
  for (const who of [bea, cyd]) await s.world.join(f.api, ada, who, 'member');
  await tasks(f, ada.id);
  const [one] = (await ada.get(`${f.api}/work`)).body.agents;
  agent = one.id;
  agentName = one.definition.name;
  team = (
    await ada.post(`${f.api}/teams`, {
      definition: {
        name: 'Accueil',
        lead: bea.id,
        members: [
          { kind: 'person', id: bea.id },
          { kind: 'person', id: cyd.id },
          { kind: 'agent', id: agent },
        ],
      },
    })
  ).body.id;
  const make = async (definition: object) =>
    (
      await ada.post(`${f.api}/goals`, {
        place: { kind: 'team', id: team },
        definition: { start: day(-40), by: day(50), owner: bea.id, unit: '', ...definition },
      })
    ).body.id as string;
  goal = await make({
    text: 'Garder 60 clients qui reviennent',
    target: 60,
    from: 30,
    unit: 'clients',
    guard: { text: 'Pas plus de 5 % de remise', bound: 5, unit: '%' },
  });
  await ada.put(`${f.api}/goals/${goal}/figure`, { part: 'goal', value: 41 });
  share = await make({
    text: 'Neuf tâches sur dix terminées',
    target: 90,
    unit: '%',
    count: {
      model: f.model('Tâches du projet'),
      of: 'share',
      good: [{ field: 'step', is: 'any', value: ['Fait'] }],
    },
  });
  page = await s.open(at('/bets'), { as: ada });
}, 120_000);
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'left');
  await s.stop();
  expect(s.complaints).toEqual([]);
});

describe('bets and review', () => {
  it('1. written from a goal; what is missing is said; what is so already is refused', async () => {
    await page.getByRole('heading', { name: 'Aucun pari pour le moment' }).waitFor();
    await shot(page, 'none');
    await to(page, at(`/${share}`));
    await page.getByRole('link', { name: 'Nouveau pari' }).click();
    await title(page, 'Nouveau pari');
    await page.getByRole('button', { name: 'Commencer ce pari' }).click();
    const wrong = page.getByRole('alert');
    for (const what of ['Dites ce que vous croyez.', 'Choisissez un jour de bilan à venir.'])
      await wrong.getByText(what).waitFor();
    await shot(page, 'missing');
    await page.getByLabel('Nous croyons que…').fill('Un point le lundi fait finir plus de tâches');
    await page.getByLabel('Donc nous allons…').fill('Dix minutes debout, chaque lundi');
    await page.getByLabel('Ce qui le montrera').fill('tâches terminées');
    await page.getByLabel('Bilan le').fill(day(21));
    // Counted as the goal itself is: 2 of 8.
    await page.locator('.gl-pre').getByText('25').waitFor();
    await page.getByLabel('Réussi à partir de').last().fill('20');
    await page.getByRole('button', { name: 'Commencer ce pari' }).click();
    await wrong.getByText(/C’est déjà le cas/).waitFor();
    await page.getByLabel('Réussi à partir de').last().fill('60');
    await shot(page, 'form');
    await fits(page);
    await page.getByRole('button', { name: 'Commencer ce pari' }).click();
    await title(page, 'Un point le lundi fait finir plus de tâches');
    await page.getByText(/Écrit le .*, avant de commencer/).waitFor();
    await shot(page, 'running');
    await fits(page);
  });

  it('2 and 4. done, effect and goal apart; the effect moves on a page already open', async () => {
    for (const name of [
      'Est-ce fait ?',
      'Est-ce que cela a eu un effet ?',
      'L’objectif est-il atteint ?',
    ])
      await page.getByRole('heading', { name }).waitFor();
    const since = page.locator('.bt-bars > div').last();
    await since.getByText('25').waitFor();
    const { records } = (
      await ada.post(`${f.api}/records/list`, { model: f.model('Tâches du projet') })
    ).body;
    const open = records.filter((r: { values: { step: string } }) => r.values.step !== 'Fait');
    await ada.post(`${f.api}/changes`, {
      ops: open.slice(0, 4).map((r: { id: string }) => ({
        kind: 'record.update',
        record: r.id,
        values: { step: 'Fait' },
      })),
    });
    await since.getByText('75').waitFor();
    // What was before stays.
    await page.locator('.bt-bars > div').first().getByText('25').waitFor();
  });

  let asked: string;
  it('9. an agent’s idea waits; a member proposes, who answers for the goal begins', async () => {
    const { rows } = await inSpace(s.world.db, f.id, (tx) =>
      tx.query<{ id: string }>(
        `insert into bets (space_id, goal_id, goal_text, place_kind, place_id, state, definition, by, seen)
       select space_id, id, definition ->> 'text', place_kind, place_id, 'asked', $2, $3, $4
       from goals where id = $1 returning id`,
        [
          goal,
          JSON.stringify({
            text: 'Rappeler le lendemain fait revenir plus de clients',
            act: 'Je prépare un rappel le lendemain de chaque visite',
            who: { kind: 'agent', id: agent },
            what: 'visites suivies d’une autre',
            side: 'least',
            need: 50,
            unit: '%',
            count: null,
            from: { value: 26, cases: 34 },
            did: { text: 'rappels faits', target: 20 },
            review: day(30),
          }),
          JSON.stringify({ kind: 'agent', id: agent }),
          JSON.stringify([
            { text: 'Trois clients sont revenus après un appel', record: null },
            { text: 'Personne ne rappelle aujourd’hui', record: null },
          ]),
        ],
      ),
    );
    asked = rows[0]!.id;
    const lead = await s.open(`${f.at}/today`, { as: bea });
    await lead.getByText(`${agentName} propose un pari`).waitFor();
    await shot(lead, 'today');
    await fits(lead);
    await lead.getByRole('button', { name: 'Relire' }).click();
    await lead.getByRole('heading', { name: `Ce que ${agentName} a vu` }).waitFor();
    await shot(lead, 'asked');
    await fits(lead);
    await lead.getByRole('button', { name: 'Corriger' }).click();
    await title(lead, 'Corriger le pari');
    expect(await lead.getByLabel('Aujourd’hui').inputValue()).toBe('26');
    await lead.goBack();
    await lead.getByRole('button', { name: 'Commencer ce pari' }).click();
    await lead.getByText(/0 sur 20/).waitFor();
    await lead.context().close();

    const hers = await s.open(at(`/bets/new?goal=${goal}`), { as: cyd });
    await hers.getByLabel('Nous croyons que…').fill('Un café offert fait rester');
    await hers.getByLabel('Donc nous allons…').fill('Un café à chaque visiteur');
    await hers.getByLabel('Ce qui le montrera').fill('visites de plus de dix minutes');
    await hers.getByLabel('Aujourd’hui').fill('20');
    await hers.getByLabel('Nombre de cas').fill('15');
    await hers.getByLabel('Réussi à partir de').last().fill('40');
    await hers.getByLabel('Bilan le').fill(day(15));
    await hers.getByRole('button', { name: 'Proposer ce pari' }).click();
    await hers.getByText('La personne qui répond de l’objectif décide.').first().waitFor();
    expect(await hers.getByRole('button', { name: 'Commencer ce pari' }).count()).toBe(0);
    await to(page, new URL(hers.url()).pathname);
    await hers.context().close();
    await page.getByRole('button', { name: 'Refuser' }).click();
    const box = page.getByRole('dialog');
    expect(await box.getByRole('button', { name: 'Refuser' }).isDisabled()).toBe(true);
    await box.getByLabel('Pourquoi').fill('Le budget est déjà pris');
    await box.getByRole('button', { name: 'Refuser' }).click();
    await title(page, 'Objectifs');
    await page.getByText('Rappeler le lendemain').first().waitFor();
    expect(await page.getByText('Un café offert').count()).toBe(0);
  });

  it('5 and 7. seven cases say nothing; going on changes the day alone', async () => {
    await to(page, at(`/bets/${asked}`));
    await page.getByRole('button', { name: 'Écrire les chiffres' }).first().click();
    const box = page.getByRole('dialog');
    await box.getByLabel(/rappels faits/).fill('9');
    await box.getByLabel(/visites suivies/).fill('86');
    await box.getByLabel('Nombre de cas').fill('7');
    await shot(page, 'figures');
    await box.getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByText('9 sur 20').waitFor();
    await due(asked);
    await page.reload();
    const verdict = page.getByRole('group', { name: 'Le bilan' });
    for (const name of [/^A marché/, /^N’a pas marché/])
      expect(await verdict.getByRole('button', { name }).isDisabled()).toBe(true);
    await shot(page, 'few');
    await page.getByLabel('Nouveau jour de bilan').fill(day(12));
    await page.getByLabel('Pourquoi').fill('Trop peu de visites pendant les fêtes');
    await page.getByRole('button', { name: 'Continuer le pari' }).click();
    await page.getByText('Trop peu de visites pendant les fêtes').waitFor();
    await verdict.waitFor({ state: 'detached' });
  });

  it('6 and 8. kept, it becomes a skill; a limit passed is seen first', async () => {
    await figures(asked, 62, 21, 20);
    await ada.put(`${f.api}/goals/${goal}/figure`, { part: 'guard', value: 8 });
    await page.getByRole('button', { name: 'Faire le bilan maintenant' }).click();
    await page.getByText(/Le critère est tenu, mais une limite est dépassée/).waitFor();
    const next = page.getByRole('group', { name: 'Et maintenant ?' });
    expect(await next.getByRole('button', { name: /^Changer/ }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    await ada.put(`${f.api}/goals/${goal}/figure`, { part: 'guard', value: 3 });
    await page.getByText(/Le critère est tenu, mais/).waitFor({ state: 'detached' });
    await next.getByRole('button', { name: /^Garder/ }).click();
    await page.getByLabel('Ce que l’on retient').fill('Un rappel le lendemain suffit, même court.');
    expect(await page.getByLabel(agentName, { exact: true }).isChecked()).toBe(true);
    await shot(page, 'closing');
    await fits(page);
    await page.getByRole('button', { name: 'Terminer le bilan' }).click();
    await page.getByRole('heading', { name: /^Bilan du/ }).waitFor();
    await shot(page, 'ended');
    const { agents } = (await ada.get(`${f.api}/work`)).body;
    expect(agents.find((a: { id: string }) => a.id === agent).definition.skills).toHaveLength(1);
  });

  it('7. changed: a new one starts from it; stopped: the lesson stays', async () => {
    const old = await save(ada, { text: 'Publier le mardi fait lire davantage' });
    await figures(old, 35, 9);
    await due(old);
    await to(page, at(`/bets/${old}`));
    await page.getByRole('button', { name: /^N’a pas marché/ }).waitFor();
    await page.getByRole('button', { name: /^Changer/ }).click();
    await page
      .getByLabel('Ce que l’on retient')
      .fill('Le jour ne change rien : c’est la photo qui compte.');
    await page.getByRole('button', { name: 'Terminer le bilan' }).click();
    await title(page, 'Nouveau pari');
    expect(await page.getByLabel('Aujourd’hui').inputValue()).toBe('35');
    await page.getByText('Le jour ne change rien').waitFor();
    await page.getByLabel('Nous croyons que…').fill('Montrer le meuble fini fait lire davantage');
    await page.getByLabel('Bilan le').fill(day(30));
    await page.getByRole('button', { name: 'Commencer ce pari' }).click();
    await title(page, 'Montrer le meuble fini fait lire davantage');
    await page.getByRole('link', { name: 'Publier le mardi fait lire davantage' }).waitFor();
  });

  it('12 and 13. the review, from what is seen outside to what is decided', async () => {
    await due(await save(ada, { text: 'Répondre dans l’heure rassure' }));
    await page.getByRole('link', { name: 'Revenir à l’objectif' }).click();
    await page.getByRole('heading', { name: 'Paris' }).waitFor();
    await shot(page, 'goal');
    await fits(page);
    await to(page, at('/review'));
    await page.getByText('Garder 60 clients qui reviennent').first().waitFor();
    await page.getByRole('button', { name: 'Noter ce que l’on voit au dehors' }).click();
    const box = page.getByRole('dialog');
    await box.getByLabel('Ce qui s’est passé').fill('Un hôtel a choisi un autre atelier');
    expect(await box.getByRole('button', { name: 'Enregistrer' }).isDisabled()).toBe(true);
    await box.getByLabel('D’où cela vient').fill('Son e-mail du 22 décembre');
    await shot(page, 'note');
    await box.getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByText('Perdu : Un hôtel a choisi un autre atelier').waitFor();
    await page.getByText('Répondre dans l’heure rassure').waitFor();
    const text = page.getByRole('textbox', { name: 'Ce que l’on décide' });
    await text.fill('Bea appelle l’hôtel mardi. On garde les rappels du lendemain.');
    await shot(page, 'review');
    await fits(page);
    await page.getByRole('button', { name: 'Terminer la revue' }).click();
    await page.getByRole('heading', { name: 'Revues passées' }).waitFor();
    await page.getByText('Bea appelle l’hôtel mardi.').last().waitFor();
    // The list comes back first, the field empties right after.
    await expect.poll(() => text.inputValue()).toBe('');
    await shot(page, 'reviewed');
    await page.getByRole('link', { name: 'En faire un pari' }).click();
    await page.getByText('Vu au dehors : Un hôtel a choisi un autre atelier').waitFor();
  });

  it('14 and 15. what was learned, failures included; on the page of an agent too', async () => {
    await to(page, at('/learnt'));
    await page.getByText('Le jour ne change rien').waitFor();
    await page.getByText('Un rappel le lendemain suffit').waitFor();
    await shot(page, 'learnt');
    await fits(page);
    await to(page, at('/bets'));
    await shot(page, 'bets');
    await fits(page);
    await to(page, `${f.at}/agents/${agent}?show=sheet`);
    await page.getByRole('heading', { name: 'Paris et leçons' }).waitFor();
    await shot(page, 'agent');
    await fits(page);
  });

  it('17. in English, in the dark, on a phone, by keyboard', async () => {
    const night = await s.open(at('/bets'), { as: ada, lang: 'en', theme: 'dark' });
    await night.locator('.bt-row').first().waitFor();
    await shot(night, 'bets-dark-en');
    await night.locator('.bt-row').first().focus();
    await night.keyboard.press('Enter');
    await night.locator('.bt-3').waitFor();
    await shot(night, 'bet-dark-en');
    await night.context().close();
    const phone = await s.open(at('/review'), { as: ada, size: PHONE });
    await phone.locator('.bt-out').waitFor();
    await shot(phone, 'review-phone');
    await to(phone, at('/bets'));
    await shot(phone, 'bets-phone');
    const add = (await phone.getByRole('link', { name: 'Nouveau pari' }).boundingBox())!;
    expect(add.x + add.width).toBeLessThanOrEqual(PHONE.width);
    await phone.locator('.bt-row').first().tap();
    await phone.locator('.bt-3').waitFor();
    await shot(phone, 'bet-phone');
    await phone.context().close();
  });
});
