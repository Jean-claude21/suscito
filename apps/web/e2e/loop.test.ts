import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let anne: Person;
beforeAll(async () => {
  s = await createStage();
  anne = await s.world.person('anne', 'fr');
});
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'loop');
  await s.stop();
});

const MESSAGE = {
  from: 'Claire Dubois <claire@example.com>',
  subject: 'Bibliothèque',
  text: 'Bonjour, faites-vous des bibliothèques sur mesure ?',
};

/** One machine for each person: the one of the first test stays for all of them. */
describe('the loop', () => {
  it('3, 4, 5. from an empty company to a reply that left, corrected by a person', async () => {
    const { body } = await anne.post('/v1/companies', { name: 'Neuve' });
    const page = await s.open(`/c/${body.id}/today`, { as: anne });
    // 11. nothing pretends to work without a machine
    await page.getByRole('button', { name: 'Installer le départ' }).click();
    const connect = page.getByRole('main').getByRole('link', { name: 'Relier' });
    await connect.waitFor();
    await s.world.machine(anne);
    await connect.waitFor({ state: 'detached' });

    await page.getByRole('button', { name: 'Coller un message' }).click();
    await page.getByLabel('De la part de').fill(MESSAGE.from);
    await page.getByLabel('Objet').fill(MESSAGE.subject);
    await page.getByLabel('Message', { exact: true }).fill(MESSAGE.text);
    await page.getByRole('button', { name: 'Faire entrer' }).click();
    // Never reloaded: it arrives by itself.
    const ask = page.getByRole('article', { name: /Envoyer cet e-mail à claire@example.com/ });
    await ask.waitFor();

    // 5. sent back with a remark: the agent starts again with it
    await ask.getByRole('button', { name: 'Renvoyer avec une remarque' }).click();
    await ask.getByRole('textbox').fill('Demande aussi les dimensions.');
    await ask.getByRole('button', { name: 'Renvoyer avec une remarque' }).click();
    await ask.getByText('Demande aussi les dimensions.').waitFor();
    expect(s.world.sent.filter((m) => m.to === 'claire@example.com')).toEqual([]);

    // 3. corrected, then accepted
    await ask.getByRole('button', { name: 'Corriger' }).click();
    await ask.getByLabel('Texte').fill('Bonjour Claire, oui. Quelles dimensions ?');
    await ask.getByRole('button', { name: 'Envoyer ainsi' }).click();
    await ask.waitFor({ state: 'detached' });
    await expect
      .poll(() => s.world.sent.filter((m) => m.to === 'claire@example.com').map((m) => m.text))
      .toEqual(['Bonjour Claire, oui. Quelles dimensions ?']);

    // 4. the case tells it all
    await page.getByRole('link', { name: 'Dossiers' }).first().click();
    await page.getByRole('link', { name: /Bibliothèque/ }).click();
    const steps = page.getByRole('main');
    for (const said of [
      'Message reçu',
      MESSAGE.text,
      'Comprendre les messages',
      'Demande comprise',
      'Préparer la réponse',
      'E-mail envoyé',
      'Bonjour Claire, oui. Quelles dimensions ?',
    ])
      await steps.getByText(said).first().waitFor();
    await steps.locator('summary', { hasText: 'Comprendre les messages' }).click();
    await steps.getByText('Réveillé par').first().waitFor();
    expect(s.complaints.splice(0)).toEqual([]);
  });

  it('accepts from a phone, straight from the link of the notice', async () => {
    const { api, at } = await s.company(anne, 'Téléphone');
    await anne.post(`${api}/messages`, MESSAGE);
    const open = async () => (await anne.get(`${api}/requests`)).body;
    await expect.poll(async () => (await open()).length, { timeout: 15_000 }).toBe(1);
    const [ask] = await open();
    const page = await s.open(`${at}/requests/${ask.id}`, { as: anne, size: PHONE });
    const before = s.world.sent.length;
    await page.getByRole('button', { name: 'Envoyer', exact: true }).tap();
    await expect.poll(() => s.world.sent.length).toBeGreaterThan(before);
    await expect.poll(async () => (await open()).length).toBe(0);
  });

  it('6. talks with an agent; what is being written survives another page', async () => {
    const { at } = await s.company(anne, 'Discussion');
    const page = await s.open(`${at}/talks/new`, { as: anne });
    await page.getByRole('main').getByRole('button', { name: 'Nora' }).click();
    const box = page.getByRole('main').getByRole('textbox');
    await box.fill('Bonjour Nora');
    await box.press('Enter');
    await page.getByRole('log').getByText('You said: Bonjour Nora').waitFor();
    await box.fill('Un brouillon');
    await page.getByRole('link', { name: 'Dossiers' }).first().click();
    await page.goBack();
    await expect.poll(() => box.inputValue()).toBe('Un brouillon');
  });

  it('11. says that the machine went away, and what to do', async () => {
    const bob = await s.world.person('bob', 'fr');
    const { at } = await s.company(bob);
    const machine = await s.world.machine(bob);
    const page = await s.open(`${at}/connections`, { as: bob });
    await page.getByText('Relié, prêt à travailler').waitFor();
    await machine.stop();
    await page.getByText('Éteint : le travail attend').waitFor();
    // Each program has its own steps, and the key is never asked again to change program.
    await page.getByRole('button', { name: 'Codex', exact: true }).click();
    await page.getByText('codex login').waitFor();
    await page.getByRole('button', { name: 'Antigravity', exact: true }).click();
    await page.getByText('agy acp --login').waitFor();
    await page.getByText('SUSCITO_AGENTS=antigravity').waitFor();
    await page.getByRole('link', { name: 'Aujourd’hui' }).first().click();
    await page.getByText('Votre machine est éteinte.').waitFor();
  });
});
