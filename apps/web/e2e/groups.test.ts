import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let bob: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let hers: Page;
let his: Page;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
const write = async (p: Page, to: string, text: string) => {
  await p.getByRole('textbox', { name: `Écrire à ${to}` }).fill(text);
  await p.keyboard.press('Enter');
};

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  bob = await s.world.person('bob', 'fr');
  c = await s.company(ada);
  await s.world.join(c.api, ada, bob, 'member');
  await s.world.machine(ada);
  [hers, his] = await Promise.all([
    s.open(`${c.at}/today`, { as: ada }),
    s.open(`${c.at}/today`, { as: bob }),
  ]);
}, 60_000);
afterAll(async () => {
  if (shots) await s.see(shots, 'groups');
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

/** Opens a conversation by the two bars, as anyone does. */
async function toTalk(p: Page, tab: 'Groupes' | 'Directs', name: RegExp) {
  await p
    .locator('#side')
    .getByRole('link', { name: /^Discussions/ })
    .click();
  const second = p.locator('#second');
  await second.getByRole('button', { name: new RegExp(`^${tab}`) }).click();
  await second.getByRole('link', { name }).click();
}

test('1 and 7. two people talk; what is not read shows, then goes', async () => {
  await toTalk(hers, 'Directs', /^bob/);
  await hers.getByText('Seuls bob et vous pouvez lire cette discussion.').waitFor();
  await write(hers, 'bob', 'Tu as les tarifs ?');
  await hers.getByRole('log').getByText('Tu as les tarifs ?').waitFor();

  // It arrives on his screen by itself.
  await his.locator('#side').getByLabel('1 discussion non lue').waitFor();
  await his
    .locator('#side')
    .getByRole('link', { name: /Discussions/ })
    .click();
  await shot(his, 'talks-unread');
  // The list opens by itself where something waits.
  await his.locator('#second').getByRole('link', { name: /^ada/ }).click();
  await his.getByRole('log').getByText('Tu as les tarifs ?').waitFor();
  await expect.poll(() => his.getByLabel(/non lu/).count()).toBe(0);
  await hers.getByText(/Lu par bob/).waitFor();
  await write(his, 'ada', 'Oui, je te les envoie.');
  await hers.getByRole('log').getByText('Oui, je te les envoie.').waitFor();
  await shot(hers, 'talk-two');
  expect(new URL(hers.url()).pathname).toContain('/people/');
});

test('2, 4, 5 and 8. a group: agents listen, the named one answers', async () => {
  await hers.goto(`${s.world.url}${c.at}/talks/new`);
  const main = hers.getByRole('main');
  for (const name of ['bob', 'Nora', 'Basile'])
    await main.getByRole('button', { name, exact: true }).click();
  await main.getByRole('textbox', { name: 'Nom du groupe' }).fill('Salon de printemps');
  await shot(hers, 'group-new');
  await write(hers, 'Salon de printemps', 'On se retrouve ici pour le salon.');
  await hers.getByRole('heading', { level: 1, name: 'Salon de printemps' }).waitFor();
  await hers.getByText('4 participants, eux seuls peuvent lire').waitFor();
  // Both agents read, and have nothing to say.
  await hers.getByText(/Lu par .*Nora/).waitFor();
  await hers.getByText(/Lu par .*Basile/).waitFor();
  expect(await hers.getByRole('log').getByText('I have nothing to add').count()).toBe(0);

  const box = hers.getByRole('textbox', { name: 'Écrire à Salon de printemps' });
  // A slow screen: whoever types on after a name must not see their words mixed.
  await hers.evaluate(() => {
    window.requestAnimationFrame = (then) => window.setTimeout(() => then(0), 150);
  });
  await box.pressSequentially('Dis-moi @no');
  const list = hers.getByRole('listbox', { name: 'Qui voulez-vous nommer ?' });
  await list.getByRole('option', { name: /Nora/ }).waitFor();
  await shot(hers, 'group-name');
  await hers.keyboard.press('Enter');
  expect(await box.inputValue()).toBe('Dis-moi @Nora ');
  await box.pressSequentially('où en est le stand ?');
  await hers.route('**/say', async (route) => {
    await new Promise((ok) => setTimeout(ok, 400));
    await route.continue();
  });
  await hers.keyboard.press('Enter');
  // What is typed while a message leaves is the next one.
  await box.pressSequentially(' Merci');
  await expect.poll(() => box.inputValue()).toBe('Merci');
  await box.fill('');
  await hers.unroute('**/say');
  await hers.getByRole('log').getByText('You said: Dis-moi @Nora où en est le stand ?').waitFor();

  await toTalk(his, 'Groupes', /^Salon de printemps/);
  await his.getByRole('log').locator('b', { hasText: '@Nora' }).waitFor();
  await his.getByRole('button', { name: 'Ouvrir le panneau' }).click();
  const beside = his.getByRole('complementary', { name: 'À côté' });
  await beside.getByRole('button', { name: 'Salon de printemps' }).click();
  await beside
    .getByRole('group', { name: 'Ce qui réveille Basile' })
    .getByRole('button', { name: 'Son nom' })
    .click();
  await expect
    .poll(() =>
      beside
        .getByRole('group', { name: 'Ce qui réveille Basile' })
        .getByRole('button', { name: 'Son nom' })
        .getAttribute('aria-pressed'),
    )
    .toBe('true');
  await shot(his, 'group');

  // Renamed, someone out; then he leaves and it is gone for him.
  await beside.getByRole('button', { name: 'Modifier le groupe' }).click();
  const form = his.getByRole('dialog');
  await form.getByLabel('Nom du groupe').fill('Salon');
  await form.getByRole('button', { name: 'Basile', exact: true }).click();
  await form.getByRole('button', { name: 'Enregistrer' }).click();
  await hers.getByRole('heading', { level: 1, name: 'Salon', exact: true }).waitFor();
  await hers.getByText('3 participants, eux seuls peuvent lire').waitFor();
  await beside.getByRole('button', { name: 'Quitter le groupe' }).click();
  await his.getByRole('dialog').getByRole('button', { name: 'Quitter le groupe' }).click();
  await his.waitForURL(/\/talks$/);
  await expect
    .poll(() => his.getByRole('main').getByRole('link', { name: /Salon/ }).count())
    .toBe(0);
});

test('9. a team has its conversation, that follows its members', async () => {
  const { agents } = (await ada.get(`${c.api}/work`)).body;
  const team = await ada.post(`${c.api}/teams`, {
    definition: {
      name: 'Contenu',
      purpose: 'Une annonce claire par semaine.',
      members: [
        { kind: 'person', id: ada.id },
        { kind: 'person', id: bob.id },
        { kind: 'agent', id: agents[0].id },
      ],
    },
  });
  await toTalk(hers, 'Groupes', /^Contenu/);
  await hers.getByRole('heading', { level: 1, name: 'Contenu' }).waitFor();
  await write(hers, 'Contenu', 'Bonjour à toute l’équipe');
  await hers.getByRole('log').getByText('Bonjour à toute l’équipe').waitFor();
  await hers.getByText('Réservé à ses membres').waitFor();
  await toTalk(his, 'Groupes', /^Contenu.*1/);
  await his.getByRole('log').getByText('Bonjour à toute l’équipe').waitFor();
  await hers.getByText(/Lu par/).waitFor();
  await shot(hers, 'team-talk');
  await hers.getByRole('button', { name: 'L’équipe' }).click();
  await hers.getByRole('heading', { name: 'Membres' }).waitFor();
  expect(team.status).toBe(200);
});

test('10. on a phone, dark', async () => {
  const phone = await s.open(`${c.at}/talks`, { as: ada, size: PHONE, theme: 'dark' });
  await phone
    .locator('#second')
    .getByRole('link', { name: /^Salon/ })
    .waitFor();
  await shot(phone, 'talks-phone');
  await phone
    .locator('#second')
    .getByRole('link', { name: /^Salon/ })
    .click();
  const box = phone.getByRole('textbox', { name: 'Écrire à Salon' });
  await box.pressSequentially('@');
  await phone.getByRole('option', { name: /Nora/ }).tap();
  expect(await box.inputValue()).toBe('@Nora ');
  await shot(phone, 'group-phone');
  await phone.getByRole('button', { name: 'Ouvrir le panneau' }).click();
  await phone
    .getByRole('complementary', { name: 'À côté' })
    .getByRole('button', { name: 'Salon', exact: true })
    .click();
  await shot(phone, 'group-about-phone');
  await phone.goto(`${s.world.url}${c.at}/talks/new`);
  await shot(phone, 'new-phone');
  const wide = await phone.evaluate(() => document.documentElement.scrollWidth);
  expect(wide).toBeLessThanOrEqual(PHONE.width);
});
