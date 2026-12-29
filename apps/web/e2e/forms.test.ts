/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { firm, fits, shot } from './firm.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let bea: Person;
let f: Awaited<ReturnType<typeof firm>>;
let page: Page;
let at: string;
let link: string;
const box = (p = page) => p.getByRole('dialog', { name: 'Formulaire public' });
const answers = async () =>
  (await ada.post(`${f.api}/records/list`, { model: f.model('Demandes de dépense') })).body
    .records as any[];

beforeAll(async () => {
  if (process.env.SHOTS) await mkdir(process.env.SHOTS, { recursive: true });
  s = await createStage();
  [ada, bea] = await Promise.all([s.world.person('Ada', 'fr'), s.world.person('Bea', 'fr')]);
  f = await firm(s, ada, ['spending']);
  await s.world.join(f.api, ada, bea, 'member');
  const { apps } = (await ada.get(`${f.api}/menu`)).body;
  const { id, pages } = apps.find((a: any) => a.id === f.apps.spending);
  at = `${f.at}/apps/${id}/${pages.find((p: any) => p.aim === 'form').id}`;
  page = await s.open(at, { as: ada });
}, 90_000);
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'left');
  await s.stop();
  expect(s.complaints).toEqual([]);
});

describe('a form for people without an account', () => {
  it('1, 4. whoever manages chooses, writes, opens, and has a link', async () => {
    await page.getByRole('button', { name: 'Ouvrir au public' }).click();
    await shot(page, 'settings');
    await fits(page);
    await box().getByLabel('Titre de la page').fill('Demander un remboursement');
    await box()
      .getByLabel('Quelques lignes d’accueil')
      .fill('Pour les bénévoles.\nUne demande par achat.');
    await box()
      .getByRole('textbox', { name: 'Question pour « Dépense »' })
      .fill('Qu’avez-vous acheté ?');
    await box().getByRole('textbox', { name: 'Aide pour « Montant »' }).fill('Celui du ticket');
    await box().getByRole('button', { name: 'Retirer Remarque' }).click();
    await box().getByRole('button', { name: 'Remarque' }).waitFor();
    await box().getByRole('button', { name: 'Monter « À quoi elle sert »' }).click();
    // What the table requires cannot be left out.
    expect(await box().getByRole('button', { name: 'Retirer Montant' }).isDisabled()).toBe(true);
    await box()
      .getByLabel('À quoi serviront les réponses')
      .fill('Nous lisons votre demande pour vous rembourser.');
    await box().getByLabel('L’adresse où vous écrire').fill('caisse@example.com');
    await box()
      .getByLabel(/^Ce qu’on lit une fois/)
      .fill('Réponse sous trois jours.');
    await box().getByRole('button', { name: 'Ouvrir au public' }).click();
    const given = box().getByRole('textbox', { name: 'Le lien à donner' });
    await given.waitFor();
    link = await given.inputValue();
    // In sight, though one opened from the foot of the form.
    const seen = () =>
      given.evaluate((e) => {
        const [me, around] = [e, e.closest('dialog')!].map((x) => x.getBoundingClientRect());
        return me!.top >= around!.top && me!.bottom <= around!.bottom;
      });
    await expect.poll(seen).toBe(true);
    await shot(page, 'opened');
    await box().getByRole('button', { name: 'Fermer' }).first().click();
    await page.getByText('Aucune réponse par le lien public').waitFor();
    await fits(page);
  });

  it('2, 9. without an account, one opens the link, fills it in, and it is a record', async () => {
    const out = await s.open(new URL(link).pathname);
    await out.getByRole('heading', { level: 1, name: 'Demander un remboursement' }).waitFor();
    await shot(out, 'public');
    await fits(out);
    const answer = await out.request.get(link);
    expect(answer.headers()['x-robots-tag']).toContain('noindex');
    await out.getByText('Nous lisons votre demande pour vous rembourser.').waitFor();
    expect(await out.getByRole('link', { name: 'caisse@example.com' }).count()).toBe(1);
    expect(await out.getByRole('link', { name: 'Confidentialité' }).count()).toBeGreaterThan(0);
    for (const inside of ['Étape', 'Demandée', 'Justificatif', 'Remarque', 'Hugo'])
      expect(await out.locator('body').innerText()).not.toContain(inside);
    await out.getByLabel('Qu’avez-vous acheté ?').fill('Des gobelets');
    await out.getByLabel('Montant').fill('18.40');
    // Another language changes the page around, and loses nothing.
    await out.getByRole('button', { name: 'English' }).click();
    await out.getByText('Report this form').waitFor();
    expect(await out.getByLabel('Qu’avez-vous acheté ?').inputValue()).toBe('Des gobelets');
    await out.getByRole('button', { name: 'Français' }).click();
    await out.getByRole('button', { name: 'Envoyer' }).click();
    await out.getByRole('heading', { name: 'Votre réponse est envoyée' }).waitFor();
    await out.getByText('Réponse sous trois jours.').waitFor();
    await shot(out, 'sent');
    await out.getByRole('button', { name: 'Envoyer une autre réponse' }).click();
    expect(await out.getByLabel('Qu’avez-vous acheté ?').inputValue()).toBe('');
    await out.context().close();
    const [made] = await answers();
    expect(made.values).toMatchObject({
      title: 'Des gobelets',
      amount: { amount: '18.40', currency: 'EUR' },
      step: 'Demandée',
    });
    // Seen without a reload by whoever is there, and said to come from outside.
    await page.getByText('1 réponse reçue par le lien public').waitFor();
    await page.goto(`${s.world.url}${f.at}/base/${f.model('Demandes de dépense')}/${made.id}`);
    await page.getByText('Envoyé du dehors, à vérifier').first().waitFor();
    await page.getByRole('button', { name: 'Tout confirmer' }).waitFor();
    await shot(page, 'record');
  });

  it('11. on a phone, in the dark, in English, with the keyboard alone', async () => {
    const phone = await s.open(new URL(link).pathname, { size: PHONE });
    await phone.getByRole('heading', { level: 1 }).waitFor();
    await shot(phone, 'phone');
    await phone.context().close();
    const dark = await s.open(new URL(link).pathname, { lang: 'en', theme: 'dark' });
    await dark.getByLabel('Qu’avez-vous acheté ?').focus();
    await dark.keyboard.type('Tape');
    // The trap is never met on the way.
    const met = new Set<string>();
    for (let i = 0; i < 12; i++) {
      await dark.keyboard.press('Tab');
      met.add(await dark.evaluate(() => (document.activeElement as HTMLInputElement).name ?? ''));
    }
    expect(met.has('website')).toBe(false);
    await dark.getByLabel('Montant').focus();
    await dark.keyboard.type('4');
    await shot(dark, 'dark');
    await dark.keyboard.press('Enter');
    await dark.getByRole('heading', { name: 'Your answer is sent' }).waitFor();
    expect(await answers()).toHaveLength(2);
    await dark.context().close();
  });

  it('8, 10. who does not manage sees no way to it; what is open is among the ways in', async () => {
    const hers = await s.open(at, { as: bea });
    await hers.getByRole('heading', { level: 1, name: /Demander/ }).waitFor();
    await hers.getByLabel('Montant').waitFor();
    expect(await hers.getByRole('button', { name: /public/ }).count()).toBe(0);
    await hers.context().close();
    await page.goto(`${s.world.url}${f.at}/connections`);
    await page.getByRole('link', { name: 'Demander un remboursement' }).scrollIntoViewIfNeeded();
    await page.getByText('2 réponses reçues').waitFor();
    await shot(page, 'ways-in');
    await fits(page);
    await page.getByRole('link', { name: 'Demander un remboursement' }).click();
    await page.waitForURL(`**${at}`);
  });

  it('5. closed, the link says so, and not whose it was', async () => {
    await page.getByRole('button', { name: 'Ouvert au public' }).click();
    await box().getByRole('button', { name: 'Changer le lien' }).click();
    await page.getByRole('dialog').last().getByRole('button', { name: 'Changer le lien' }).click();
    const given = box().getByRole('textbox', { name: 'Le lien à donner' });
    await expect.poll(() => given.inputValue()).not.toBe(link);
    const now = await given.inputValue();
    await box().getByRole('button', { name: 'Fermer au public' }).click();
    await page.getByRole('dialog').last().getByRole('button', { name: 'Fermer au public' }).click();
    await page.getByRole('button', { name: 'Ouvrir au public' }).waitFor();
    const out = await s.open(new URL(link).pathname);
    await out.getByRole('heading', { name: 'Ce formulaire est fermé' }).waitFor();
    await shot(out, 'closed');
    await out.goto(now);
    await out.getByRole('heading', { name: 'Ce formulaire est fermé' }).waitFor();
    expect(await out.locator('body').innerText()).not.toContain('Colibri');
    // A browser tells of each address that answers nothing: this is what is wanted here.
    const other = s.complaints.filter((line) => !/form\/.*404/.test(line));
    s.complaints.splice(0, Infinity, ...other);
  });
});
