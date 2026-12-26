import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let anne: Person;
beforeAll(async () => {
  s = await createStage();
  anne = await s.world.person('anne', 'fr');
});
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'base-diagram');
  await s.stop();
});
const text = (key: string, label: string) => ({ kind: 'text', key, label });
const link = (key: string, label: string, model: string, multiple = false) => ({
  kind: 'link',
  key,
  label,
  model,
  multiple,
});

describe('the drawing of the base', () => {
  it('is empty, then draws itself while others work', async () => {
    const { body } = await anne.post('/v1/companies', { name: 'Atelier' });
    const [api, at] = [`/v1/c/${body.id}`, `/c/${body.id}`];
    const make = async (name: string, fields: object[] = [], description = '') => {
      const op = {
        kind: 'model.create',
        name,
        description,
        fields: [text('title', 'Nom'), ...fields],
      };
      return (await anne.post(`${api}/changes`, { ops: [op] })).body.effects[0].id as string;
    };
    const page = await s.open(`${at}/base`, { as: anne });
    await page.getByRole('link', { name: 'Diagramme', exact: true }).click();
    await page.waitForURL('**/base/diagram');
    await page.getByRole('button', { name: 'Nouveau modèle' }).waitFor();

    // Someone else, or an agent, builds the base: the page follows, never reloaded.
    const client = await make('Client', [text('email', 'E-mail')], 'Qui nous écrit.');
    await page.getByRole('region', { name: 'Client' }).waitFor();
    const item = await make('Article', [{ kind: 'money', key: 'price', label: 'Prix' }]);
    const order = await make('Commande', [
      link('client', 'Client', client),
      link('items', 'Articles', item, true),
    ]);
    await make('Livraison', [link('order', 'Commande', order), link('client', 'Remis à', client)]);
    await make('Note', [text('body', 'Texte')]);
    const wires = page.locator('.models path.w');
    await expect.poll(() => wires.count()).toBe(4);
    await page.getByText('Sans lien avec les autres').waitFor();

    // A model, in words
    await page.getByRole('button', { name: 'Commande', exact: true }).click();
    const panel = page.getByRole('complementary', { name: 'Commande' });
    await panel.getByText('par « Articles », plusieurs fiches').waitFor();
    await panel.getByText('par « Commande », une fiche').waitFor();
    expect(await page.locator('.models path.w.lit').count()).toBe(3);

    // Changed from here, and still here
    await panel.getByRole('button', { name: 'Champs' }).click();
    const form = page.getByRole('dialog');
    await form.getByRole('button', { name: 'Ajouter un champ' }).click();
    await form.getByLabel('Nom du champ').last().fill('Remise');
    await form.getByRole('button', { name: 'Enregistrer' }).click();
    await form.waitFor({ state: 'detached' });
    await page.getByRole('region', { name: 'Commande' }).getByText('Remise').waitFor();
    expect(page.url()).toContain('/base/diagram');

    // A model that another cites cannot go: no line ever points at nothing.
    const gone = await anne.post(`${api}/changes`, {
      ops: [{ kind: 'model.delete', model: item }],
    });
    expect(gone.body.error.code).toBe('model_linked');

    // From the drawing to the records, by the keyboard
    await page.getByRole('button', { name: 'Client', exact: true }).last().focus();
    await page.keyboard.press('Enter');
    await page.getByRole('complementary', { name: 'Client' }).waitFor();
    await page.getByRole('button', { name: 'Voir les fiches' }).click();
    await page.waitForURL(`**/base/${client}`);
    expect(s.complaints.splice(0)).toEqual([]);
  });

  it('says which attributions use a model; a reader changes nothing; fits a phone', async () => {
    const { at, api } = await s.company(anne, 'Prête');
    const reader = await s.world.person('reader', 'fr');
    const { body } = await anne.post(`${api}/members`, {
      email: 'reader@example.org',
      role: 'reader',
    });
    const token = new URL(body.link).searchParams.get('token');
    expect((await reader.post('/v1/join', { token })).status).toBe(200);
    const page = await s.open(`${at}/base/diagram`, { as: reader, size: PHONE });
    await page.locator('.mo button').first().click();
    const panel = page.getByRole('complementary');
    await panel.getByRole('link', { name: /Comprendre les messages/ }).waitFor();
    expect(await page.getByRole('button', { name: 'Champs' }).count()).toBe(0);
    expect(await page.getByRole('button', { name: 'Modèle', exact: true }).count()).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    expect(s.complaints.splice(0)).toEqual([]);
  });
});
