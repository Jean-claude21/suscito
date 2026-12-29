import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStage, type Person, type Stage } from './stage.ts';

let s: Stage;
let anne: Person;
beforeAll(async () => {
  s = await createStage();
  anne = await s.world.person('anne', 'fr');
});
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'people');
  await s.stop();
});

describe('people', () => {
  it('10. invites; the person arrives; a reader sees no action that is not theirs', async () => {
    const { at, api } = await s.company(anne);
    await s.world.machine(anne);
    await anne.post(`${api}/messages`, {
      from: 'a@example.com',
      subject: 'Bonjour',
      text: 'Oui ?',
    });
    await expect
      .poll(async () => (await anne.get(`${api}/requests`)).body.length, { timeout: 15_000 })
      .toBe(1);
    const page = await s.open(`${at}/administration`, { as: anne });
    await page.getByLabel('Adresse e-mail à inviter').fill('reader@example.org');
    await page.locator('form').getByRole('combobox').selectOption({ label: 'Lit seulement' });
    await page.getByRole('button', { name: 'Inviter' }).click();
    const link = await page.getByRole('textbox', { name: 'Lien d’invitation' }).inputValue();
    expect(s.world.sent.some((m) => m.to === 'reader@example.org' && m.text.includes(link))).toBe(
      true,
    );

    // Not the one invited: refused.
    const other = await s.world.person('other', 'fr');
    const wrong = await s.open(new URL(link).pathname + new URL(link).search, { as: other });
    await wrong.getByRole('button', { name: 'Rejoindre' }).click();
    await wrong.getByText('Cette invitation a expiré').waitFor();
    s.complaints.length = 0;

    const reader = await s.world.person('reader', 'fr');
    const guest = await s.open(new URL(link).pathname + new URL(link).search, { as: reader });
    await guest.getByRole('button', { name: 'Rejoindre' }).click();
    await guest.waitForURL('**/today');
    await guest.getByText('Attend quelqu’un d’autre').waitFor();
    const models = (await anne.get(`${api}/models`)).body;
    const { agents, attributions } = (await anne.get(`${api}/work`)).body;
    const [item] = (await anne.get(`${api}/cases?kind=case`)).body;
    const [ask] = (await anne.get(`${api}/requests`)).body;
    const team = (
      await anne.post(`${api}/teams`, {
        definition: { name: 'Accueil', members: [{ kind: 'agent', id: agents[0].id }] },
      })
    ).body;
    for (const place of [
      '/today',
      '/talks',
      '/cases',
      `/cases/${item.id}`,
      `/requests/${ask.id}`,
      '/diagram',
      `/diagram/${attributions[0].id}`,
      `/agents/${agents[0].id}?beside=about`,
      `/agents/${agents[0].id}?show=sheet`,
      `/agents/${agents[0].id}?show=way`,
      `/agents/${agents[0].id}?show=activity`,
      '/files',
      '/teams',
      `/teams/${team.id}`,
      `/base/${models[0].id}`,
    ]) {
      await guest.goto(s.world.url + at + place);
      await guest.getByRole('main').waitFor();
      await guest.waitForTimeout(250);
      const does = await guest
        .getByRole('main')
        .locator('button:enabled:not(.dh), input:enabled, textarea:enabled, select:enabled')
        .evaluateAll((all) =>
          all
            // What closes the panel beside changes nothing.
            .filter(
              (e) =>
                (e as HTMLElement).checkVisibility() &&
                !e.matches('.pan > header *, .ch [aria-expanded]'),
            )
            .map((e) => e.getAttribute('aria-label') ?? e.textContent ?? ''),
        );
      const acts =
        /Envoyer|Corriger|Refuser|Accepter|Supprimer|Enregistrer|Créer|Ajouter|Fermer|Modèle|Fiche$|Champs|Écrire|faire|Changer|Donner|Reprendre/;
      expect(
        // The faces of a page are read, as anything else.
        does.filter((name) => acts.test(name) && !['Fiche'].includes(name)),
        place,
      ).toEqual([]);
    }
    // What an agent may do can be read, and only read.
    await guest.goto(`${s.world.url}${at}/agents/${agents[0].id}?show=sheet`);
    const rights = guest.getByRole('definition').filter({ hasText: 'Demande' });
    await rights.first().waitFor();
    expect(await guest.getByRole('link', { name: 'Administration' }).count()).toBe(0);
    expect(s.complaints.splice(0)).toEqual([]);
  });

  it('someone from elsewhere sees nothing of the company', async () => {
    const { at } = await s.company(anne);
    const stranger = await s.world.person('stranger', 'fr');
    const page = await s.open(`${at}/today`, { as: stranger });
    await page.getByRole('heading', { name: 'Cette page n’existe pas' }).waitFor();
  });
});
