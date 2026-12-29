/* eslint-disable @typescript-eslint/no-explicit-any -- what the server answers is read as it comes */
import { mkdir } from 'node:fs/promises';
import type { Locator, Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let page: Page;
let phone: Page;
let talk: string;
let photo: string;
const shots = process.env.SHOTS;

const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(250);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
const say = (text: string, files: string[] = []) =>
  ada.post(`${c.api}/cases/${talk}/say`, { text, files });
const log = (p = page) => p.getByRole('log');
/** The question that waits, on the screen. */
const card = (question: string | RegExp, p = page) =>
  log(p).getByRole('article', { name: question });
/** Has the agent ask, looks at it on both screens, and gives the card. */
async function ask(question: string, piece: object): Promise<Locator> {
  await say(`USE ask_person ${JSON.stringify({ question, piece })}`);
  const it = card(question);
  await it.getByRole('button', { name: 'Répondre avec des mots' }).waitFor();
  const small = card(question, phone);
  await small.getByRole('button', { name: 'Répondre avec des mots' }).waitFor();
  for (const p of [page, phone])
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0);
  await shot(page, `ask-${(piece as { kind: string }).kind}`);
  await shot(phone, `ask-${(piece as { kind: string }).kind}-phone`);
  return it;
}
/** What the agent was told, once it goes on. */
async function received(nth: number): Promise<any> {
  let told: string[] = [];
  const read = async () => {
    const { messages } = (await ada.get(`${c.api}/cases/${talk}`)).body;
    told = messages.map((m: any) => m.text).filter((t: string) => t.startsWith('I received:'));
    return told.length;
  };
  await expect.poll(read).toBe(nth);
  return JSON.parse(told.at(-1)!.slice('I received: '.length));
}

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  c = await s.company(ada);
  await s.world.machine(ada);
  const { agents } = (await ada.get(`${c.api}/work`)).body;
  const nora = agents.find((a: any) => a.definition.name === 'Nora');
  const blank = await s.blank();
  const data = await blank.evaluate(() => {
    const it = Object.assign(document.createElement('canvas'), { width: 640, height: 420 });
    const x = it.getContext('2d')!;
    x.fillStyle = '#c9a26b';
    x.fillRect(0, 0, 640, 420);
    x.fillStyle = '#7a4d23';
    x.fillRect(90, 150, 460, 40);
    return it.toDataURL('image/png').split(',')[1]!;
  });
  await blank.close();
  photo = (await ada.send(c.api, 'photo.png', Buffer.from(data, 'base64'))).body.id;
  talk = (
    await ada.post(`${c.api}/talks`, {
      with: [{ kind: 'agent', id: nora.id }],
      text: 'USE list_files {}',
      files: [photo],
    })
  ).body.id;
  const at = `${c.at}/talks/${talk}`;
  [page, phone] = await Promise.all([
    s.open(at, { as: ada }),
    s.open(at, { as: ada, size: PHONE, theme: 'dark' }),
  ]);
  await log().getByText('photo.png').last().waitFor();
}, 90_000);
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('1, 4 and 5. a table is corrected: its totals follow, and the agent gets the same', async () => {
  const it = await ask('Ces quantités sont-elles bonnes ?', {
    kind: 'table',
    title: 'Ce qu’il faut commander',
    add: true,
    remove: true,
    columns: [
      { key: 'what', label: 'Article' },
      { key: 'n', label: 'Quantité', kind: 'number', editable: true },
      { key: 'price', label: 'Prix', kind: 'money' },
      {
        key: 'sum',
        label: 'Montant',
        kind: 'money',
        calc: { do: 'multiply', of: ['n', 'price'] },
        total: true,
      },
    ],
    rows: [
      { what: 'Chaise', n: 4, price: 49.9 },
      { what: 'Table', n: 1, price: 310 },
      { what: 'Lampe', n: 2, price: 35.05 },
    ],
  });
  const total = it.getByRole('row', { name: 'Totaux' });
  expect(await total.textContent()).toContain('579,70');
  await it.getByLabel('Quantité, ligne 1').fill('5');
  await expect.poll(() => total.textContent()).toContain('629,60');
  await it.getByRole('button', { name: 'Retirer la ligne 3' }).click();
  await expect.poll(() => total.textContent()).toContain('559,50');
  await it.getByText('Modifié par vous').waitFor();
  // What was being corrected is still there after going elsewhere.
  await page.reload();
  await expect.poll(() => total.textContent()).toContain('559,50');
  await shot(page, 'table-corrected');
  await it.getByRole('button', { name: 'Valider' }).click();
  const { their_version, what_they_changed } = await received(1);
  expect(their_version.totals.sum).toEqual({ amount: '559.50', currency: 'EUR' });
  expect(what_they_changed).toEqual(['line 1, Quantité: 4 → 5', 'line 3 removed']);
  // Answered, it is a line that opens again on what was given.
  await it.getByRole('button', { name: /Ces quantités/ }).click();
  await expect.poll(() => total.textContent()).toContain('559,50');
  expect(await it.getByRole('button', { name: 'Valider' }).count()).toBe(0);
  await shot(page, 'table-answered');
});

test('1 and 3. a form already begun, a field that is required, and a proposal taken back', async () => {
  const it = await ask('Est-ce bien cela ?', {
    kind: 'form',
    title: 'La réunion',
    fields: [
      { kind: 'text', key: 'subject', label: 'Sujet', required: true },
      { kind: 'date', key: 'day', label: 'Jour', required: true },
      { kind: 'choice', key: 'where', label: 'Lieu', options: ['Bureau', 'Appel'] },
      { kind: 'checkbox', key: 'open', label: 'Ouverte à tous' },
      { kind: 'text', key: 'note', label: 'À préparer', long: true },
    ],
    values: { subject: 'Point du mois', where: 'Bureau' },
  });
  await it.getByLabel('Sujet').fill('Autre');
  await it.getByRole('button', { name: 'Revenir à la proposition' }).click();
  expect(await it.getByLabel('Sujet').inputValue()).toBe('Point du mois');
  // The day is missing: it does not leave.
  await it.getByRole('button', { name: 'Valider' }).click();
  expect(
    await it.getByLabel('Jour').evaluate((e: HTMLInputElement) => e.validity.valueMissing),
  ).toBe(true);
  await it.getByLabel('Jour').fill('2027-02-03');
  await it.getByLabel('Lieu').selectOption('Appel');
  await it.getByRole('button', { name: 'Valider' }).click();
  const { their_version, what_they_changed } = await received(2);
  expect(their_version).toEqual({ subject: 'Point du mois', day: '2027-02-03', where: 'Appel' });
  expect(what_they_changed).toEqual(['Lieu']);
});

test('1 and 7. choices, slots and steps, with the keyboard alone', async () => {
  const choices = await ask('Quelle image ?', {
    kind: 'choices',
    options: [
      { label: 'Sobre', detail: 'Fond clair, un seul objet', picture: photo },
      { label: 'Vivante', detail: 'Des gens au travail', picture: photo },
    ],
  });
  await choices.getByRole('radio', { name: /Sobre/ }).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  expect((await received(3)).their_version).toEqual(['Vivante']);

  const slots = await ask('Quel moment ?', {
    kind: 'slots',
    slots: [
      { from: '2027-02-03T09:00', to: '2027-02-03T10:00' },
      { from: '2027-02-03T14:30', to: '2027-02-03T15:30' },
      { from: '2027-02-04T11:00', note: 'Le plus tôt pour Paul' },
    ],
  });
  await slots.getByRole('button', { name: /14:30/ }).focus();
  await page.keyboard.press('Space');
  await slots.getByRole('button', { name: 'Valider' }).press('Enter');
  expect((await received(4)).their_version.from).toBe('2027-02-03T14:30');

  const steps = await ask('Ce plan vous va ?', {
    kind: 'steps',
    steps: [
      { label: 'Écrire le texte', detail: 'Une page au plus', state: 'done' },
      { label: 'Choisir la photo' },
      { label: 'Publier' },
    ],
  });
  await steps.getByRole('button', { name: 'Descendre « Choisir la photo »' }).press('Enter');
  await steps.getByRole('textbox', { name: 'Nouvelle étape' }).fill('Prévenir l’équipe');
  await page.keyboard.press('Enter');
  await steps.getByText('Prévenir l’équipe').waitFor();
  await steps.getByRole('button', { name: 'Valider' }).press('Enter');
  const { their_version, what_they_changed } = await received(5);
  expect(their_version).toEqual([
    'Écrire le texte',
    'Publier',
    'Choisir la photo',
    'Prévenir l’équipe',
  ]);
  expect(what_they_changed).toEqual(['added: Prévenir l’équipe', 'order changed']);
});

test('1. a text, marks on a picture, and an answer in words from a phone', async () => {
  const text = await ask('Je publie ceci ?', { kind: 'text', text: 'Bonjour à tous.' });
  await text.getByRole('textbox').fill('Bonjour à toutes et à tous.');
  await text.getByRole('button', { name: 'Valider' }).click();
  expect((await received(6)).their_version).toBe('Bonjour à toutes et à tous.');

  const picture = await ask('Que faut-il changer ?', {
    kind: 'picture',
    title: 'La photo du plateau',
    file: photo,
    marks: [{ x: 30, y: 40, text: 'Trop sombre' }],
  });
  const image = picture.getByRole('img', { name: 'La photo du plateau' });
  await image.scrollIntoViewIfNeeded();
  await image.click({ position: { x: 200, y: 60 } });
  await page.keyboard.type('Couper ici');
  const mark = picture.getByRole('button', { name: /^Repère 1/ });
  await mark.press('ArrowRight');
  await shot(page, 'picture-marked');
  await picture.getByRole('button', { name: 'Valider' }).click();
  const { their_version } = await received(7);
  expect(their_version).toHaveLength(2);
  expect(their_version[0]).toEqual({ x: 31, y: 40, text: 'Trop sombre' });
  expect(their_version[1].text).toBe('Couper ici');

  await ask('Lequel ?', { kind: 'choices', options: [{ label: 'A' }, { label: 'B' }] });
  const small = card('Lequel ?', phone);
  await small.getByRole('button', { name: 'Répondre avec des mots' }).tap();
  await small.getByRole('textbox', { name: 'Votre réponse' }).fill('Aucun des deux');
  await small.getByRole('button', { name: 'Répondre', exact: true }).tap();
  await log().getByText('I received: Aucun des deux').waitFor();
  // Read as it is written: what one says next would otherwise join this same work.
  await expect
    .poll(async () => {
      const { messages, runs } = (await ada.get(`${c.api}/cases/${talk}`)).body;
      return (
        messages.at(-1).text === 'I received: Aucun des deux' &&
        runs.every((r: any) => !['ready', 'running'].includes(r.state))
      );
    })
    .toBe(true);
});

test('1 and 2. a chart and a table are shown; what is badly described never appears', async () => {
  const chart = {
    kind: 'chart',
    title: 'Messages reçus',
    along: 'time',
    labels: ['Oct.', 'Nov.', 'Déc.'],
    series: [
      { name: 'Site', values: [12, 19, 31] },
      { name: 'E-mail', values: [22, 18, null] },
    ],
  };
  await say(`USE show ${JSON.stringify({ piece: chart })}`);
  await log().getByRole('figure', { name: 'Messages reçus' }).waitFor();
  const steps = { kind: 'steps', title: 'Où j’en suis', steps: [{ label: 'Lire', state: 'done' }] };
  await say(`USE show ${JSON.stringify({ piece: steps })}`);
  await log().getByRole('region', { name: 'Où j’en suis' }).waitFor();
  await shot(page, 'shown');
  await shot(phone, 'shown-phone');
  await say(`USE show ${JSON.stringify({ piece: { kind: 'page', title: 'Un piège' } })}`);
  await log().getByText('Refused: bad_piece').waitFor();
  expect(await log().getByRole('region', { name: 'Un piège' }).count()).toBe(0);
});

test('6. an e-mail is kept as a draft, corrected: nothing leaves', async () => {
  const mail = { to: 'lea@example.com', subject: 'Votre question', text: 'Bonjour Léa' };
  await say(`USE act_send_message ${JSON.stringify(mail)}`);
  const it = card(/Envoyer cet e-mail à lea@example.com/);
  await it.getByRole('button', { name: 'Changer ceci' }).click();
  await it.getByRole('button', { name: 'Corriger moi-même' }).click();
  await it.getByLabel('Texte').fill('Chère Léa');
  await shot(page, 'draft');
  await it.getByRole('button', { name: 'Garder en brouillon' }).click();
  await page.getByText('Gardé en brouillon : rien n’est parti.').waitFor();
  await log().getByRole('button', { name: 'Ouvrir Votre question.md' }).click();
  await page.getByRole('dialog').getByText('Chère Léa').waitFor();
  expect(s.world.sent.filter((m) => m.to === mail.to)).toEqual([]);
});

test('7. in English, on a tablet, nothing goes over the side', async () => {
  const tablet = await s.open(`${c.at}/talks/${talk}`, {
    as: ada,
    lang: 'en',
    size: { ...DESK, width: 1024 },
  });
  await tablet.getByRole('log').getByRole('figure', { name: 'Messages reçus' }).waitFor();
  const over = await tablet.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(over).toBeLessThanOrEqual(0);
});
