/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fakeReader } from '../../server/test/reader.ts';
import { firm, fits, shot, tasks } from './firm.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let bea: Person;
let f: Awaited<ReturnType<typeof firm>>;
let page: Page;
const second = (p: Page) => p.locator('#second');
const pages = async () =>
  (await ada.get(`${f.api}/menu`)).body.apps
    .find((a: any) => a.id === f.apps.projects)
    ?.pages.map((p: any) => p.name);
const part = (what: string) => page.goto(`${s.world.url}${f.at}/setup/${f.apps.projects}/${what}`);

beforeAll(async () => {
  if (process.env.SHOTS) await mkdir(process.env.SHOTS, { recursive: true });
  s = await createStage({ reader: fakeReader().reader });
  [ada, bea] = await Promise.all([s.world.person('Ada', 'fr'), s.world.person('Bea', 'fr')]);
  f = await firm(s, ada, ['projects', 'events']);
  await s.world.join(f.api, ada, bea, 'member');
  await tasks(f, ada.id);
  await ada.post(`${f.api}/teams`, {
    definition: { name: 'Boutique', members: [{ kind: 'person', id: bea.id }] },
  });
  page = await s.open(`${f.at}/apps/${f.apps.projects}`, { as: ada });
}, 90_000);
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'left');
  await s.stop();
  expect(s.complaints).toEqual([]);
});

describe('what sets an application', () => {
  it('6. a page is added, named, moved, hidden, removed and brought back: the menu follows', async () => {
    await second(page).getByRole('link', { name: 'Configurer' }).click();
    await page.getByRole('heading', { level: 1, name: 'Pages' }).waitFor();
    await shot(page, 'pages');
    await fits(page);
    await page.getByRole('link', { name: 'Ajouter une page' }).click();
    // What the table does not allow is there, with the reason.
    const gallery = page.getByRole('radio', { name: /Galerie/ });
    await gallery.getByText('Cette table n’a pas d’image').waitFor();
    await gallery.click({ force: true });
    expect(await gallery.getAttribute('aria-checked')).toBe('false');
    await page.getByRole('radio', { name: /Calendrier/ }).click();
    await page.getByLabel('Nom dans le menu').fill('Échéances');
    await shot(page, 'new-page');
    await fits(page);
    await page.getByRole('button', { name: 'Ajouter la page' }).click();
    await page.getByRole('heading', { level: 1, name: 'Échéances' }).waitFor();
    await second(page).getByRole('link', { name: 'Échéances' }).waitFor();

    await part('pages');
    const name = page.getByLabel('Nom de la page Échéances');
    await name.fill('Dates');
    await name.press('Enter');
    await expect.poll(pages).toContain('Dates');
    await page.getByRole('button', { name: 'Monter Dates' }).click();
    await expect.poll(pages).toEqual(['Accueil', 'Tâches', 'Planning', 'Dates', 'Projets']);
    await page.getByRole('button', { name: 'Mettre Dates hors du menu' }).click();
    await page.getByText(/hors du menu/).waitFor();
    await page.getByRole('button', { name: 'Retirer la page Dates' }).click();
    await page.getByText('Page retirée. Ses fiches restent.').waitFor();
    await expect.poll(pages).not.toContain('Dates');
    await page.getByRole('button', { name: 'Annuler' }).click();
    await expect.poll(pages).toEqual(['Accueil', 'Tâches', 'Planning', 'Dates', 'Projets']);
  });

  it('7. its tables are drawn with their links; one more brings its page', async () => {
    await part('tables');
    await page.locator('.tmap path.w').first().waitFor({ state: 'attached' });
    await shot(page, 'tables');
    await fits(page);
    await page.getByRole('button', { name: 'Ajouter une table' }).click();
    await page.getByRole('dialog').getByRole('textbox').fill('Fournisseurs');
    await shot(page, 'new-table');
    await page.getByRole('dialog').getByRole('button', { name: 'Ajouter une table' }).click();
    await page.getByText('« Fournisseurs » est prête, avec sa page.').waitFor();
    expect(await pages()).toContain('Fournisseurs');
    await page.locator('.ln1', { hasText: 'Fournisseurs' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Ajouter un champ' }).waitFor();
    await page.keyboard.press('Escape');
  });

  it('8. it is given to a team or a person in one gesture, or table by table', async () => {
    await part('access');
    const hers = async () =>
      (await bea.get(`${f.api}/menu`)).body.apps.map((a: any) => a.name) as string[];
    await page.getByLabel(/Tout le monde/).selectOption('none');
    await expect.poll(hers).not.toContain('Projets et tâches');
    await page.getByLabel(/Boutique/).selectOption('read');
    await expect.poll(hers).toContain('Projets et tâches');
    await shot(page, 'access');
    await fits(page);
    await page.locator('.ln1', { hasText: 'Liste des projets' }).click();
    await page.getByRole('dialog').waitFor();
    await shot(page, 'access-table');
    await page.keyboard.press('Escape');
    await page.getByLabel(/Tout le monde/).selectOption('');
    await page.getByLabel(/Boutique/).selectOption('');
  });

  it('what it is called, its icon, who keeps it', async () => {
    await part('about');
    await page.getByLabel('Nom', { exact: true }).fill('Chantiers');
    await page.getByLabel('Nom', { exact: true }).press('Enter');
    await page.getByRole('button', { name: 'Icône 1', exact: true }).click();
    await page.getByLabel('Agent qui la tient').selectOption({ label: 'Sacha' });
    await expect
      .poll(async () => {
        const { body } = await ada.get(`${f.api}/apps/${f.apps.projects}`);
        return [body.name, body.icon, !!body.holder];
      })
      .toEqual(['Chantiers', 'box', true]);
    await shot(page, 'about');
    await fits(page);
  });

  it('9. a sentence proposes one: read, corrected, then made', async () => {
    await page.goto(`${s.world.url}${f.at}/apps`);
    await page.getByRole('link', { name: 'Nouvelle application' }).click();
    const said = page.getByLabel('Que voulez-vous suivre ?');
    await said.fill('Achats: ce qui est commandé, et quand cela arrive');
    await shot(page, 'new');
    await fits(page);
    await page.getByRole('button', { name: 'Proposer une application' }).click();
    await page.getByRole('heading', { level: 1, name: 'À relire avant de créer' }).waitFor();
    await shot(page, 'review');
    await fits(page);
    await page.getByLabel('Nom', { exact: true }).fill('Nos achats');
    await page.getByRole('button', { name: 'Créer l’application' }).click();
    await second(page).getByRole('heading', { name: 'Nos achats' }).waitFor();
    // Nobody else sees it yet.
    expect((await bea.get(`${f.api}/menu`)).body.apps.map((a: any) => a.name)).not.toContain(
      'Nos achats',
    );
  });

  it('10 and 15. a file keeps it whole; it is installed elsewhere on a table already there', async () => {
    await part('about');
    await page.getByRole('button', { name: 'Enregistrer comme fichier' }).click();
    await shot(page, 'export');
    await fits(page);
    await page.getByRole('button', { name: 'Voir ce qui part' }).click();
    await page
      .getByText(/Aucune fiche/)
      .last()
      .waitFor();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Enregistrer le fichier' }).click(),
    ]);
    const kept = join(tmpdir(), `app-${f.id}.json`);
    await download.saveAs(kept);
    const file = JSON.parse(await readFile(kept, 'utf8'));
    expect(file.pages.map((p: any) => p.name)).toContain('Dates');

    const { id } = (await ada.post('/v1/companies', { name: 'Ailleurs' })).body;
    const list = file.models.find((m: any) => m.name === 'Liste des projets');
    await ada.post(`/v1/c/${id}/changes`, {
      ops: [{ kind: 'model.create', name: 'Chantiers menés', fields: list.fields }],
    });
    const phone = await s.open(`/c/${id}/apps/new`, { as: ada, size: PHONE, theme: 'dark' });
    await shot(phone, 'new-phone');
    await phone.locator('input[type=file]').setInputFiles(kept);
    await phone
      .getByLabel('Pour « Liste des projets »')
      .selectOption({ label: 'Utiliser « Chantiers menés », déjà là' });
    await phone.getByText('Déjà là', { exact: true }).waitFor();
    await shot(phone, 'review-phone');
    await phone.getByRole('button', { name: 'Créer l’application' }).tap();
    await phone.locator('.ptabs').getByRole('link', { name: 'Planning' }).waitFor();
    const names = (await ada.get(`/v1/c/${id}/models`)).body.map((m: any) => m.name);
    expect(names).not.toContain('Liste des projets');

    await phone.goto(`${s.world.url}/c/${id}/apps/new`);
    const broken = join(tmpdir(), `broken-${f.id}.json`);
    await writeFile(broken, '{"hello": 1}');
    await phone.locator('input[type=file]').setInputFiles(broken);
    await phone.getByText(/il est abîmé/).waitFor();
    // The browser says that the file was refused, as it must be.
    expect(new Set(s.complaints.splice(0).map((c) => c.split(' status of ')[1]))).toEqual(
      new Set(['422 (Unprocessable Entity)']),
    );
    await phone.context().close();
  });

  it('10. every ready one is read and made, in both languages', async () => {
    for (const lang of ['fr', 'en'] as const) {
      const eve = await s.world.person(`eve-${lang}`, lang);
      const { id } = (await eve.post('/v1/companies', { name: 'Neuve' })).body;
      const p = await s.open(`/c/${id}/apps/new`, { as: eve, lang });
      const ready = p.locator('.lines1 .ln1');
      await ready.first().waitFor();
      const names = await ready.locator('b').allTextContents();
      expect(names.length).toBeGreaterThanOrEqual(8);
      if (lang === 'en') await shot(p, 'new-en');
      for (const name of names) {
        await p.goto(`${s.world.url}/c/${id}/apps/new`);
        await ready.filter({ has: p.getByText(name, { exact: true }) }).click();
        await p.getByRole('button', { name: /^(Créer l’application|Create)/ }).click();
        await p.waitForURL(/\/apps\/[0-9a-f-]{36}/);
      }
      expect((await eve.get(`/v1/c/${id}/menu`)).body.apps).toHaveLength(names.length);
      await p.context().close();
    }
  }, 60_000);

  it('11. taken away: what goes, what stays, and back in one gesture with its pins', async () => {
    await page.goto(`${s.world.url}${f.at}/apps`);
    await page.getByRole('button', { name: 'Épingler « Chantiers »' }).click();
    const pinned = page.locator('#side').getByRole('link', { name: 'Chantiers' });
    await pinned.waitFor();
    await part('about');
    await page.getByRole('button', { name: 'Retirer l’application' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText('Tâches du projet, 8 fiches').waitFor();
    await shot(page, 'away');
    await fits(page);
    await dialog.getByRole('button', { name: 'Retirer l’application' }).click();
    await page.getByText('« Chantiers » est retirée. Ses fiches restent.').waitFor();
    await pinned.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Annuler' }).click();
    await pinned.waitFor();
    expect(await pages()).toContain('Dates');
  });

  it('all tables, and what no application shows, are in Administration', async () => {
    await page.goto(`${s.world.url}${f.at}/administration?show=tables`);
    await page.getByRole('heading', { level: 1, name: 'Toutes les tables' }).waitFor();
    await page
      .getByText(/dans Chantiers/)
      .first()
      .waitFor();
    await shot(page, 'all-tables');
    await fits(page);
  });
});
