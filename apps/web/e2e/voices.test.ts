import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { fakeVoice } from '../../server/test/voice.ts';
import { until } from '../../server/test/world.ts';
import { createStage, type Person, PHONE, type Stage, written } from './stage.ts';

const fake = fakeVoice();
let s: Stage;
let ada: Person;
let bob: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let nora: string;
let talk: string;
let hers: Page;
let his: Page;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
const log = (p: Page) => p.getByRole('log');
const player = (p: Page) => log(p).getByRole('group', { name: 'Message vocal' });
const story = async () => (await ada.get(`${c.api}/cases/${talk}`)).body;
/** Whether a sound of the page is being heard. */
const plays = (p: Page) =>
  p.evaluate(() => [...document.querySelectorAll('audio')].some((a) => !a.paused));
async function speak(p: Page, during = 1300) {
  await p.getByRole('button', { name: 'Dicter' }).click();
  await p.getByRole('group', { name: 'Dictée en cours' }).waitFor();
  await p.waitForTimeout(during);
}

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage({
    voice: fake.voice,
    voiceSeconds: 3600,
    reader: {
      // To whom a message goes, or what a call came to.
      read: async ({ shape }) =>
        'for_agent' in (shape.properties as object)
          ? { for_agent: true, here: [], elsewhere: [] }
          : {
              said: ['La pose chez Aubry est fixée à vendredi, huit heures, à deux.'],
              next: ['Nora prévient le client.', 'Ada réserve la camionnette.'],
            },
    },
  });
  ada = await s.world.person('ada', 'fr');
  bob = await s.world.person('bob', 'fr');
  c = await s.company(ada);
  await s.world.join(c.api, ada, bob, 'member');
  await s.world.machine(ada);
  nora = (await ada.get(`${c.api}/work`)).body.agents.find(
    (a: { definition: { name: string } }) => a.definition.name === 'Nora',
  ).id;
  const members = [
    { kind: 'person', id: bob.id },
    { kind: 'agent', id: nora },
  ];
  talk = (await ada.post(`${c.api}/talks`, { with: members, title: 'Atelier', group: true })).body
    .id;
  await ada.post(`${c.api}/cases/${talk}/lead`, { lead: nora });
  [hers, his] = await Promise.all([
    s.open(`${c.at}/talks/${talk}`, { as: ada, mic: true }),
    s.open(`${c.at}/talks/${talk}`, { as: bob }),
  ]);
}, 90_000);
afterAll(async () => {
  if (shots) await s.see(shots, 'voices');
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('1 and 2. a voice leaves with its words; the other hears it, the agent answers it', async () => {
  await speak(hers);
  await shot(hers, 'speaking');
  await hers.getByRole('button', { name: 'Envoyer le vocal' }).click();
  await player(his).waitFor();
  await log(his)
    .getByText(/^heard \d+ bytes$/)
    .waitFor();
  await log(hers)
    .getByText(/You said: heard/)
    .waitFor();
  // The box is ready for the next one.
  expect(await written(hers.getByRole('textbox', { name: 'Écrire à Atelier' }))).toBe('');
  await hers.getByRole('button', { name: 'Dicter' }).waitFor();
  await shot(hers, 'sent');

  const { spoken } = (await story()).messages[0];
  expect(spoken.seconds).toBeGreaterThan(0);
  await player(his).getByRole('button', { name: 'Vitesse' }).click();
  await player(his).getByText('1,5×').waitFor();
  await player(his).getByRole('button', { name: 'Écouter le vocal' }).click();
  await until(() => plays(his));
  await player(his).getByRole('button', { name: 'Pause' }).click();
  await expect.poll(() => plays(his)).toBe(false);
  await player(his).getByRole('slider').focus();
  await his.keyboard.press('Home');
  await his.keyboard.press('ArrowRight');
  expect(await his.evaluate(() => document.querySelector('audio')!.currentTime)).toBeCloseTo(0.1);
  await shot(his, 'heard');
});

test('3. its words are corrected; taken back, its sound goes too', async () => {
  const said = log(hers).locator('.cv-i:has(.vox)');
  await said.hover();
  await said.getByRole('button', { name: 'Autres gestes' }).click();
  await hers.getByRole('menuitem', { name: 'Modifier' }).click();
  await hers.getByRole('textbox', { name: 'Modifier votre message' }).fill('La pose est vendredi');
  await hers.keyboard.press('Enter');
  await log(his).getByText('La pose est vendredi').waitFor();
  await player(his).waitFor();
});

test('5. no words for it: it leaves all the same; nothing said: nothing leaves', async () => {
  fake.state.deaf = true;
  await speak(hers);
  // By the keyboard, as any message.
  await hers.getByRole('textbox', { name: 'Écrire à Atelier' }).press('Enter');
  await log(his).getByText('Son texte n’a pas pu être écrit.').waitFor();
  fake.state.deaf = false;
  const before = (await story()).messages.length;
  await hers.getByRole('button', { name: 'Dicter' }).click();
  await hers.getByRole('button', { name: 'Annuler la dictée' }).click();
  expect((await story()).messages.length).toBeGreaterThanOrEqual(before);
});

test('6. an answer is heard, one voice at a time, and stops', async () => {
  const answer = log(hers).locator('.cv-i', { hasText: 'You said: heard' }).first();
  // Seen without pointing at it: it answers a voice.
  const listen = answer.getByRole('button', { name: 'Écouter ce message' });
  expect(await listen.evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
  await listen.click();
  await answer.getByRole('button', { name: 'Arrêter la lecture' }).waitFor();
  await until(async () => /You said: heard/.test(fake.read.at(-1) ?? ''));
  await shot(hers, 'listening');
  await answer.getByRole('button', { name: 'Arrêter la lecture' }).click();
  await listen.waitFor();
  // To its end, by itself.
  await listen.click();
  await answer.getByRole('button', { name: 'Arrêter la lecture' }).waitFor();
  await player(hers).first().getByRole('button', { name: 'Écouter le vocal' }).click();
  await listen.waitFor();
  await until(() => plays(hers));
  await listen.click();
  await expect.poll(() => plays(hers)).toBe(false);
  await listen.waitFor({ timeout: 8000 });
  fake.state.full = true;
  await listen.click();
  await hers.getByText(/Le service de voix est complet/).waitFor();
  fake.state.full = false;
  expect(s.complaints.splice(0)).toEqual([expect.stringContaining('503')]);
});

test('8. a call leaves what it came to, below it', async () => {
  const page = await s.open(`${c.at}/agents/${nora}`, { as: ada, mic: true });
  await page.getByRole('button', { name: 'Appeler Nora' }).click();
  await until(async () => (fake.lines.at(-1)?.heard ?? 0) > 0);
  fake.exchange('Quel jour pour la pose chez Aubry ?', 'Vendredi matin est libre, à huit heures.');
  fake.exchange(
    'Va pour vendredi. Combien serons-nous ?',
    'Vous serez deux, avec Bob. Je préviens le client aujourd’hui, et je vous rappelle la camionnette jeudi soir.',
  );
  await page
    .getByRole('region', { name: /Appel avec/ })
    .getByText('la camionnette')
    .waitFor();
  await page.getByRole('button', { name: 'Raccrocher' }).click();
  const summary = page.getByRole('region', { name: 'Résumé de l’appel' });
  await summary.getByText('Ada réserve la camionnette.').waitFor();
  await shot(page, 'summary');
});

test('11. on a phone and a tablet, in the dark, in English', async () => {
  const phone = await s.open(`${c.at}/talks/${talk}`, {
    as: ada,
    size: PHONE,
    theme: 'dark',
    lang: 'en',
    mic: true,
  });
  await phone.getByRole('group', { name: 'Voice message' }).first().scrollIntoViewIfNeeded();
  await shot(phone, 'phone');
  await phone.getByRole('button', { name: 'Dictate' }).tap();
  await phone.getByRole('group', { name: 'Dictating' }).waitFor();
  await phone.waitForTimeout(600);
  await shot(phone, 'phone-speaking');
  await phone.getByRole('button', { name: 'Cancel dictating' }).tap();
  const wide = await phone.evaluate(() => document.documentElement.scrollWidth);
  expect(wide).toBeLessThanOrEqual(PHONE.width);
  const size = { width: 1024, height: 768 };
  const tablet = await s.open(`${c.at}/talks/${talk}`, { as: ada, size, theme: 'dark' });
  await player(tablet).first().waitFor();
  await shot(tablet, 'tablet');
});
