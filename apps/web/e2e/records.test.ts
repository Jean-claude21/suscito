import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, gesture, type Person, PHONE, type Stage } from './stage.ts';
import { todayThere } from '../../server/test/world.ts';

const shots = process.env.SHOTS;
let s: Stage;
let awa: Person;
let api: string;
let at: string;
let page: Page;
let customers: string;
let quotes: string;
let aubry: string;
const shot = (name: string, of = page) => shots && of.screenshot({ path: `${shots}/${name}.png` });
const fits = (p: Page) =>
  p.evaluate(() => {
    const out = [...document.querySelectorAll('dialog, .sc, .pan-in, .lns-w')].filter(
      (e) => e.scrollWidth > e.clientWidth + 1,
    );
    return [
      ...(document.documentElement.scrollWidth > innerWidth ? ['page'] : []),
      ...out.map((e) => `${e.tagName}.${e.className}`),
    ];
  });
const write = async (...ops: object[]) => {
  const { status, body } = await awa.post(`${api}/changes`, { ops });
  expect([status, body.error]).toEqual([200, undefined]);
  return body.effects.map((e: { id: string }) => e.id) as string[];
};

beforeAll(async () => {
  s = await createStage();
  awa = await s.world.person('awa', 'fr');
  const { body } = await awa.post('/v1/companies', { name: 'Atelier Awa' });
  [api, at] = [`/v1/c/${body.id}`, `/c/${body.id}`];
  [customers] = (await write({
    kind: 'model.create',
    name: 'Clients',
    fields: [
      { kind: 'text', key: 'title', label: 'Nom' },
      { kind: 'text', key: 'address', label: 'Adresse' },
    ],
  })) as [string];
  [aubry] = (await write({
    kind: 'record.create',
    model: customers,
    values: { title: 'Menuiserie Aubry', address: '12 rue du Port, Nantes' },
  })) as [string];
  const { body: nora } = await awa.post(`${api}/agents`, {
    definition: { name: 'Nora', role: 'Suit les devis', access: { level: 'write' } },
  });
  expect(nora.id).toBeTruthy();
  await s.world.machine(awa);
  page = await s.open(`${at}/administration?show=tables`, { as: awa });
}, 60_000);
afterAll(async () => {
  if (shots) await s.see(shots, 'records');
  const complaints = s.complaints;
  await s.stop();
  expect(complaints.filter((c) => !/40[49]|422|ERR_INTERNET/.test(c))).toEqual([]);
});

test('4 and 9. ready sections make a quote, whose fields then lean on one another', async () => {
  await page.getByRole('main').getByRole('button', { name: 'Nouvelle table' }).click();
  const form = page.getByRole('dialog', { name: 'Nouvelle table' });
  await form.getByLabel('Nom de la table').fill('Devis');
  await shot('01-new-model');
  const place = async (name: string) => {
    await form.getByRole('button', { name: 'Ajouter un bloc' }).click();
    const list = page.getByRole('dialog', { name: 'Ajouter un bloc' });
    if (name === 'Numéro') await shot('02-blocks');
    await list.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await list.waitFor({ state: 'detached' });
  };
  for (const name of ['Numéro', 'Suivi', 'Lignes et total', 'Paiement']) await place(name);
  const field = (name: string) => form.getByRole('group', { name, exact: true });

  // Two fields by hand: a link, and what it brings.
  const first = form.getByRole('region', { name: 'Champs', exact: true });
  await first.getByRole('button', { name: 'Ajouter un champ' }).click();
  await first.getByLabel('Nom du champ').last().fill('Client');
  await field('Client').getByLabel('Genre').selectOption({ label: 'Lien vers une fiche' });
  await first.getByRole('button', { name: 'Ajouter un champ' }).click();
  await first.getByLabel('Nom du champ').last().fill('Adresse');
  await field('Adresse').getByText('Autres réglages').click();
  await field('Adresse')
    .getByLabel('Valeur de départ')
    .selectOption({ label: 'Reprise d’une fiche liée' });
  await field('Adresse').getByLabel('Champ à reprendre').selectOption({ label: 'Adresse' });

  // The steps are ours, and a reason is asked for one of them only.
  await field('Étape').getByLabel('Un choix par ligne').fill('Brouillon\nAccepté\nRefusé');
  await first.getByRole('button', { name: 'Ajouter un champ' }).click();
  await first.getByLabel('Nom du champ').last().fill('Raison du refus');
  await field('Raison du refus').getByLabel('Obligatoire').check();
  await field('Raison du refus').getByText('Autres réglages').click();
  await field('Raison du refus').getByRole('button', { name: 'Ajouter une condition' }).click();
  await field('Raison du refus').getByRole('button', { name: 'Refusé' }).click();
  await field('Raison du refus').scrollIntoViewIfNeeded();
  await shot('03-condition');

  await form.getByRole('button', { name: 'Figer à partir d’une étape' }).click();
  const freeze = form.getByRole('region', { name: 'Fiche figée' });
  await freeze.getByRole('group', { name: 'Figer quand il vaut' }).getByText('Accepté').click();
  await freeze.getByRole('group', { name: 'Ce qui reste' }).getByText('Montant reçu').click();
  await freeze.scrollIntoViewIfNeeded();
  await shot('04-freeze');
  expect(await fits(page)).toEqual([]);
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await form.waitFor({ state: 'detached' });
  const { body } = await awa.get(`${api}/models`);
  const devis = body.find((m: { name: string }) => m.name === 'Devis');
  quotes = devis.id;
  expect(devis.freeze.at).toEqual(['Accepté']);
  expect(devis.fields.find((f: { label: string }) => f.label === 'Adresse').start).toEqual({
    by: 'client',
    read: 'address',
  });
});

test('9. a section is kept, then placed in another model', async () => {
  await page.goto(`${s.world.url}${at}/base/${quotes}`);
  await gesture(page, 'Champs et règles');
  const form = page.getByRole('dialog', { name: /Devis/ });
  const section = form.getByRole('region', { name: 'Paiement' });
  await section.getByRole('button', { name: 'Garder comme bloc' }).click();
  const keep = page.getByRole('dialog', { name: 'Garder comme bloc' });
  await keep.getByLabel('Nom du bloc').fill('Notre paiement');
  await shot('05-keep');
  await keep.getByRole('button', { name: 'Enregistrer' }).click();
  await keep.waitFor({ state: 'detached' });
  await form.getByRole('button', { name: 'Annuler' }).click();

  await page.goto(`${s.world.url}${at}/base/${customers}`);
  await gesture(page, 'Champs et règles');
  const other = page.getByRole('dialog', { name: /Clients/ });
  await other.getByRole('button', { name: 'Ajouter un bloc' }).click();
  await page.getByRole('button', { name: /^Notre paiement/ }).click();
  await other.getByRole('button', { name: 'Enregistrer' }).click();
  await other.waitFor({ state: 'detached' });
  const { body } = await awa.get(`${api}/models`);
  const labels = body
    .find((m: { id: string }) => m.id === customers)
    .fields.map((f: { label: string }) => f.label);
  expect(labels).toEqual(expect.arrayContaining(['Nom', 'Adresse', 'Montant reçu', 'Reste dû']));
});

test('1, 3, 4 and 7. a quote written from the customer: brought, worked out, asked when it matters', async () => {
  await page.goto(`${s.world.url}${at}/base/${customers}/${aubry}`);
  await page.getByRole('main').getByRole('button', { name: 'Devis' }).click();
  const form = page.getByRole('dialog', { name: /Devis/ });
  await expect.poll(() => form.getByLabel('Adresse').inputValue()).toContain('rue du Port');
  await form.getByLabel(/^Nom/).first().fill('Bibliothèque en chêne');
  for (const [i, [item, quantity, price]] of [
    ['Chêne massif', '3', '100.10'],
    ['Pose', '2.5', '48'],
    ['Quincaillerie', '1', '19.99'],
  ].entries()) {
    await form.getByRole('button', { name: 'Ajouter une ligne' }).click();
    await form.getByLabel(`Désignation, ligne ${i + 1}`).fill(item!);
    await form.getByLabel(`Quantité, ligne ${i + 1}`).fill(quantity!);
    await form.getByLabel(`Prix unitaire, ligne ${i + 1}`).fill(price!);
  }
  await form.getByLabel(/Taux de taxe/).fill('20');
  await form.getByLabel(/Montant reçu/).fill('100');
  await form
    .getByLabel('Total à payer')
    .getByText(/528,35/)
    .waitFor();
  await form
    .getByLabel('Reste dû')
    .getByText(/428,35/)
    .waitFor();
  expect(await form.getByLabel(/Raison du refus/).count()).toBe(0);
  await form.getByLabel('Étape').selectOption('Refusé');
  await form.getByLabel(/Raison du refus/).waitFor();
  await form.getByLabel('Étape').selectOption('Brouillon');
  await shot('06-form');
  expect(await fits(page)).toEqual([]);
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await page.waitForURL(`**/base/${quotes}/*`);
  await page
    .getByText(`N-${todayThere().slice(0, 4)}-0001`)
    .first()
    .waitFor();
  await page
    .getByText(/528,35/)
    .first()
    .waitFor();
  await shot('07-record');
});

test('6 and 8. files and a conversation on the record, with an agent who has it before their eyes', async () => {
  await page.setInputFiles('input[type=file][aria-label="Joindre un fichier"]', [
    { name: 'bon-de-commande.txt', mimeType: 'text/plain', buffer: Buffer.from('BC 12') },
    { name: 'plan.txt', mimeType: 'text/plain', buffer: Buffer.from('plan') },
  ]);
  await page.getByText('bon-de-commande.txt').first().waitFor();
  await page.getByText('plan.txt').first().waitFor();
  const box = page.getByRole('textbox', { name: /Parler de cette fiche/ });
  await box.fill('@Nora USE read_case {}');
  await page.keyboard.press('Escape');
  await box.press('Enter');
  const panel = page.getByRole('complementary', { name: 'Autour de la fiche' });
  await panel.getByText(/bon-de-commande/).waitFor({ timeout: 20_000 });
  await shot('08-talk');
  expect(await fits(page)).toEqual([]);
  // Among the conversations, it says what it is about; among the files, where they are.
  await page.goto(`${s.world.url}${at}/files`);
  await page
    .getByRole('link', { name: /Bibliothèque en chêne/ })
    .first()
    .waitFor();
  await page.goto(`${s.world.url}${at}/talks`);
  await page
    .getByRole('link', { name: /Bibliothèque en chêne/ })
    .first()
    .click();
  await page
    .getByText(/bon-de-commande/)
    .first()
    .waitFor();
  await shot('09-talks');
});

test('5. accepted, it is closed, says why, and opens again by its step', async () => {
  const { body } = await awa.post(`${api}/records/list`, { model: quotes });
  const quote = body.records[0].id;
  await write({ kind: 'record.update', record: quote, values: { step: 'Accepté' } });
  await page.goto(`${s.world.url}${at}/base/${quotes}/${quote}`);
  await page.getByText(/Fiche figée à l’étape.+Accepté/).waitFor();
  expect(await page.getByRole('button', { name: 'Supprimer' }).count()).toBe(0);
  await shot('10-frozen');
  await page.getByRole('button', { name: 'Corriger' }).click();
  const form = page.getByRole('dialog');
  expect(await form.getByLabel('Désignation, ligne 1').count()).toBe(0);
  await form.getByLabel(/Montant reçu/).fill('528.35');
  await shot('11-frozen-form');
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await form.waitFor({ state: 'detached' });

  // A list shows what counts most, not the first fields.
  await page.goto(`${s.world.url}${at}/base/${quotes}`);
  await page.getByRole('cell', { name: 'Bibliothèque en chêne' }).waitFor();
  const heads = await page.getByRole('columnheader').allInnerTexts();
  expect(heads).toEqual(expect.arrayContaining(['Client', 'Numéro', 'Étape', 'Total à payer']));
  await shot('16-list');

  // On a phone, dark, in English: nothing is wider than the screen.
  const phone = await s.open(`${at}/base/${quotes}/${quote}`, {
    as: awa,
    size: PHONE,
    lang: 'en',
    theme: 'dark',
  });
  await phone.getByText(/Record frozen at the step/).waitFor();
  expect(await fits(phone)).toEqual([]);
  await shot('12-phone', phone);
  await phone.getByRole('button', { name: 'Open the conversation' }).click();
  await phone
    .getByRole('complementary', { name: 'Around the record' })
    .getByText(/bon-de-commande/)
    .waitFor();
  await shot('13-phone-talk', phone);
  await phone.goBack();
  await write({ kind: 'record.update', record: quote, values: { step: 'Brouillon' } });
  await phone.getByRole('button', { name: 'Correct' }).click();
  await phone.getByRole('dialog').getByLabel('Désignation, line 1').waitFor();
  expect(await fits(phone)).toEqual([]);
  await phone
    .getByRole('dialog')
    .getByRole('region', { name: 'Lignes', exact: true })
    .scrollIntoViewIfNeeded();
  await shot('14-phone-form', phone);

  // Nothing but the keyboard, at a middle width.
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto(`${s.world.url}${at}/base/${quotes}/${quote}?beside=no`);
  await page.getByRole('button', { name: 'Corriger' }).focus();
  await page.keyboard.press('Enter');
  const again = page.getByRole('dialog');
  await again.getByRole('button', { name: 'Ajouter une ligne' }).focus();
  await page.keyboard.press('Enter');
  await again.getByLabel('Désignation, ligne 4').waitFor();
  expect(await fits(page)).toEqual([]);
  await shot('15-middle');
  await page.keyboard.press('Escape');
});

test('without a network, what was written is said not saved, stays, and leaves once', async () => {
  const p = await s.open(`${at}/base/${customers}/${aubry}`, { as: awa });
  const written: number[] = [];
  p.on('response', (r) => void (r.url().endsWith('/changes') && written.push(r.status())));
  await p.getByRole('button', { name: 'Corriger' }).click();
  const form = p.getByRole('dialog');
  const address = form.getByLabel('Adresse');
  await address.fill('14 rue du Port, Nantes');
  await p.context().setOffline(true);
  const save = form.locator('button[type=submit]');
  await save.click();
  await form.getByText('Pas de connexion', { exact: false }).waitFor();
  expect(await address.inputValue()).toBe('14 rue du Port, Nantes');
  await p.context().setOffline(false);
  await save.click();
  await form.waitFor({ state: 'detached' });
  const { body } = await awa.get(`${api}/records/${aubry}`);
  expect(body.values.address).toBe('14 rue du Port, Nantes');
  expect(written).toEqual([200]);
  await p.context().close();
});
