import { afterAll, beforeAll, expect, it } from 'vitest';
import { createStage, PASSWORD, type Stage } from './stage.ts';

let s: Stage;
beforeAll(async () => void (s = await createStage({ signUpFor: ['ada@example.org'] })));
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'door');
  await s.stop();
});

it('a closed door says so before the form, and why an address is refused', async () => {
  const page = await s.open('/sign-up');
  await page.getByText('Suscito n’est pas encore ouvert à tous').waitFor();
  await page.getByLabel('Votre nom').fill('Bob');
  await page.getByLabel('E-mail').fill('bob@example.org');
  await page.locator('input[name=password]').fill(PASSWORD);
  await page.locator('input[name=confirm]').fill(PASSWORD);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Créer un compte' }).click();
  await page.getByText('Cette adresse n’a pas d’invitation').waitFor();
  expect(s.complaints.splice(0).filter((c) => !c.includes('403'))).toEqual([]);
});
