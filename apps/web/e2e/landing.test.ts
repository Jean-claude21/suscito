import { afterAll, beforeAll, expect, it } from 'vitest';
import { createStage, DESK, PHONE, type Stage } from './stage.ts';

let open: Stage;
let closed: Stage;
beforeAll(async () => {
  [open, closed] = await Promise.all([
    createStage(),
    createStage({ signUpFor: ['ada@example.org'] }),
  ]);
});
afterAll(async () => {
  if (process.env.SHOTS) await closed.see(process.env.SHOTS, 'landing');
  await Promise.all([open.stop(), closed.stop()]);
});

it('1. an open door leads to the account, with the address already written', async () => {
  const page = await open.open('/');
  await page.getByLabel('Votre adresse e-mail').first().fill('lina@example.org');
  await page.getByRole('button', { name: 'Créer un compte' }).first().click();
  await page.waitForURL(/sign-up/);
  expect(await page.getByLabel('E-mail').inputValue()).toBe('lina@example.org');
});

it('2. a closed door takes an address, and tells Kete', async () => {
  const page = await closed.open('/', { size: PHONE, lang: 'en' });
  await page.getByLabel('Your e-mail address').first().fill('lina@example.org');
  await page.getByRole('button', { name: 'Ask for an invitation' }).first().click();
  await page.getByText('Noted. Kete will answer you at lina@example.org.').waitFor();
  expect(closed.world.sent.at(-1)).toMatchObject({ replyTo: 'lina@example.org' });
});

it('3. one corrects the quote, and the next one follows; or nothing changes', async () => {
  const page = await closed.open('/', { size: DESK });
  const keep = page.getByRole('button', { name: 'Garder ma correction' });
  expect(await keep.isDisabled()).toBe(true);
  const correct = async (n: string) => {
    await page.getByLabel('Part de l’acompte').fill(n);
    await page.keyboard.press('Enter');
    await page.getByText(new RegExp(`Acompte de ${n}\\s% à la commande\\.`)).waitFor();
  };
  await correct('45');
  // The hand stays on what has just come.
  await page.keyboard.press('Enter');
  await page.getByText('Le devis suivant est déjà juste.').waitFor();
  expect(await page.locator('.ld-try .ld-field').innerText()).toMatch(/45\s*% à la commande/);
  await page.getByRole('button', { name: 'Recommencer' }).click();
  await correct('50');
  await page.getByRole('button', { name: 'Ne pas changer' }).click();
  await page.getByText('le devis suivant dira encore 30 %').waitFor();
  expect(await page.locator('.ld-try .ld-field').innerText()).toMatch(/30\s*% à la commande/);
});

it('4. the film waits for whoever prefers less movement, then plays, with its words', async () => {
  const page = await closed.open('/');
  const film = page.locator('video');
  await film.scrollIntoViewIfNeeded();
  const still = () => film.evaluate((v: HTMLVideoElement) => v.paused);
  expect(await still()).toBe(true);
  await page.getByRole('button', { name: 'Sous-titres' }).click();
  await page.getByRole('button', { name: 'Lire' }).click();
  await page.waitForFunction(() => document.querySelector('video')!.currentTime > 0.6);
  expect(
    await film.evaluate((v: HTMLVideoElement) => [
      v.muted,
      v.textTracks[0]!.mode,
      v.textTracks[0]!.cues!.length,
      Math.round(v.duration),
    ]),
  ).toEqual([true, 'showing', 14, 50]);
  await page.getByRole('button', { name: 'Mettre le son' }).click();
  expect(await film.evaluate((v: HTMLVideoElement) => v.muted)).toBe(false);
  await page.getByRole('button', { name: 'Arrêter' }).click();
  await page.waitForFunction(() => document.querySelector('video')!.paused);
});

it('5. it fits every width, says who, what and the difference at once, in few words', async () => {
  const page = await closed.open('/');
  for (const width of [1440, 1280, 768, 390, 360]) {
    const height = width > 1000 ? 800 : 844;
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const door = await page.getByRole('button', { name: 'Demander une invitation' }).first();
    const box = (await door.boundingBox())!;
    expect(box.y + box.height, `${width}`).toBeLessThan(height);
  }
  const said = await page.locator('main').innerText();
  expect(said.split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length).toBeLessThanOrEqual(450);
  expect(closed.complaints.splice(0)).toEqual([]);
  expect(open.complaints.splice(0)).toEqual([]);
});
