import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStage, type Person, type Stage } from './stage.ts';

let s: Stage;
let anne: Person;
beforeAll(async () => {
  s = await createStage();
  anne = await s.world.person('anne', 'fr');
});
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'design');
  await s.stop();
});

describe('designing the company', () => {
  it('7. draws the real links; a new attribution appears in the drawing', async () => {
    const { at } = await s.company(anne);
    const page = await s.open(`${at}/diagram?view=how`, { as: anne });
    const drawing = page.getByRole('region', { name: 'Schéma de l’entreprise' });
    await drawing.getByRole('link', { name: /Préparer la réponse/ }).waitFor();
    expect(await drawing.locator('path.w').count()).toBe(1);

    await page.getByRole('link', { name: 'Attribution', exact: true }).click();
    await page.getByLabel('Que faut-il faire ?').fill('Classer la demande');
    await page.getByLabel('Quand est-ce bien fait ?').fill('Dire de quoi il s’agit.');
    await page
      .getByRole('main')
      .getByRole('combobox')
      .first()
      .selectOption({ label: 'Demande comprise' });
    await page
      .getByRole('group', { name: 'Qui s’en charge ?' })
      .getByRole('button', { name: 'anne' })
      .click();
    await page.getByLabel('Que doit-il fournir ?').fill('Demande classée');
    await page.getByRole('button', { name: 'Ajouter au schéma' }).click();
    await drawing.getByRole('link', { name: /Classer la demande/ }).waitFor();
    expect(await drawing.locator('path.w').count()).toBe(2);

    // The way of an event, step by step
    await page.getByRole('button', { name: 'Suivre un événement' }).click();
    const steps = page.getByRole('complementary').getByRole('listitem');
    await expect.poll(() => steps.count()).toBe(3);
    // Someone who only waits for what nobody gives is told so
    await drawing.getByRole('link', { name: /Comprendre les messages/ }).click();
    await page.getByRole('button', { name: 'Supprimer' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
    await page.waitForURL('**/diagram?view=how');
    await page.getByRole('link', { name: 'Aujourd’hui' }).first().click();
    await page
      .getByText(/que personne ne fournit/)
      .first()
      .waitFor();
    expect(s.complaints.splice(0)).toEqual([]);
  });

  it('8. the base: a model, a record, a correction, its source, taken back, exported', async () => {
    const { body } = await anne.post('/v1/companies', { name: 'Base' });
    const page = await s.open(`/c/${body.id}/base`, { as: anne });
    await page.getByRole('main').getByRole('button', { name: 'Nouvelle table' }).click();
    let form = page.getByRole('dialog');
    await form.getByLabel('Nom de la table').fill('Commandes');
    await form.getByRole('button', { name: 'Ajouter un champ' }).click();
    await form.getByLabel('Nom du champ').last().fill('Prix');
    await form.getByLabel('Genre').last().selectOption('money');
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await form.waitFor({ state: 'detached' });

    await page.getByRole('button', { name: 'Fiche' }).first().click();
    form = page.getByRole('dialog');
    await form.getByLabel('Nom').fill('Table');
    await form.getByRole('spinbutton', { name: /Prix/ }).fill('1200.50');
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await form.waitFor({ state: 'detached' });
    await page
      .getByText(/1\s?200,50/)
      .first()
      .waitFor();

    // The new record is open beside its table.
    await page.getByRole('link', { name: 'Commandes' }).first().click();
    const link = await page.getByRole('link', { name: 'Exporter en CSV' }).getAttribute('href');
    expect((await anne.get(link!)).body).toMatch(/Table.*1200\.5/s);
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Exporter en CSV' }).click(),
    ]);
    expect(await readFile(await file.path(), 'utf8')).toMatch(/Table.*1200\.5/s);

    // Beside its table first, then on a page of its own.
    await page.getByRole('cell').getByText('Table', { exact: true }).click();
    await page.getByRole('link', { name: 'Ouvrir en grand' }).click();
    await page.getByText('Écrit par une personne ou un agent').first().waitFor();
    await page.getByRole('button', { name: 'Corriger' }).click();
    form = page.getByRole('dialog');
    await form.getByLabel('Nom').fill('Table ronde');
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByRole('heading', { name: 'Table ronde', level: 1 }).waitFor();
    // The correction is told above the writing: only it can be taken back.
    await page.getByRole('button', { name: 'Historique' }).click();
    const told = page.locator('summary', { hasText: 'Changement fait' });
    await expect.poll(() => told.count()).toBe(2);
    await told.first().click();
    await page.getByRole('button', { name: 'Annuler ce changement' }).first().click();
    await page.getByRole('heading', { name: 'Table', exact: true }).waitFor();
    expect(s.complaints.splice(0)).toEqual([]);
  });

  it('9. the rights of an agent: alone, with an accord, never; the server keeps them', async () => {
    const { at, api } = await s.company(anne);
    const page = await s.open(`${at}/today`, { as: anne });
    await page
      .getByRole('link', { name: /Basile/ })
      .first()
      .click();
    await page.getByRole('button', { name: 'Fiche', exact: true }).click();
    const rights = page.getByRole('button', { name: 'Changer ce qu’il peut faire' });
    await rights.click();
    const right = page.getByRole('group', { name: 'Envoyer un e-mail' });
    expect(await right.getByRole('button', { pressed: true }).innerText()).toBe('Demande');
    await right.getByRole('button', { name: 'Jamais' }).click();
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByText('Enregistré').waitFor();
    const { agents } = (await anne.get(`${api}/work`)).body;
    expect(
      agents.find((a: { definition: { name: string } }) => a.definition.name === 'Basile')
        .definition.rights,
    ).toEqual({
      send_message: 'never',
    });
    await page.reload();
    await rights.click();
    expect(await right.getByRole('button', { pressed: true }).innerText()).toBe('Jamais');
    expect(s.complaints.splice(0)).toEqual([]);
  });
});
