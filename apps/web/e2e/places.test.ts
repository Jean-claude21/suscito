import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fakeHost, startMachine } from '../../server/test/host.ts';
import { standIn } from '../../server/test/world.ts';
import { createStage, PHONE, type Stage } from './stage.ts';

let s: Stage;
let host: ReturnType<typeof fakeHost>;
beforeAll(async () => {
  s = await createStage((url) => {
    host = fakeHost(url, 'codex', 3000);
    return { sandbox: host.host, sandboxFor: (e) => e.startsWith('lea'), quiet: 500 };
  });
});
afterAll(async () => {
  for (const { machine } of host?.up.values() ?? []) await machine?.stop();
  await s?.stop();
});
const shots = process.env.SHOTS;

describe('where agents think', () => {
  it('3, 8. prepares a sandbox, connects a subscription, and ties an agent to it', async () => {
    const lea = await s.world.person('lea', 'fr');
    const { at, api } = await s.company(lea);
    const page = await s.open(`${at}/connections`, { as: lea });
    if (shots) await page.screenshot({ path: `${shots}/places-empty.png` });
    await page.getByRole('button', { name: 'Préparer une sandbox' }).click();
    await page.getByText('Il reste à connecter votre abonnement').waitFor();
    await page.getByRole('button', { name: 'Connecter mon abonnement' }).click();
    const box = page.getByRole('dialog');
    await expect.poll(() => box.getByLabel('Code à usage unique').inputValue()).toBe('ABCD-EFGH');
    const link = box.getByRole('link', { name: 'Ouvrir la page' });
    expect(await link.getAttribute('href')).toBe('https://sign-in.example/device');
    if (shots) await page.screenshot({ path: `${shots}/places-code.png` });
    // Nothing is reloaded: it says by itself that it is done.
    await box.getByText('Votre abonnement est connecté.').waitFor();
    await box.getByRole('button', { name: 'Fermer' }).last().click();
    await page.getByText('Endormie : elle se réveille quand du travail arrive').waitFor();
    if (shots) await page.screenshot({ path: `${shots}/places-asleep.png` });

    const { agents } = (await lea.get(`${api}/work`)).body;
    await page.goto(`${s.world.url}${at}/agents/${agents[0].id}?show=sheet`);
    await page.getByRole('button', { name: 'Changer où il pense' }).click();
    await page.getByRole('combobox', { name: /^Machine/ }).selectOption({ label: 'Sandbox' });
    await page.getByRole('combobox', { name: /^Abonnement/ }).selectOption({ label: 'Codex' });
    if (shots) {
      await page.getByRole('combobox', { name: /^Machine/ }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${shots}/places-agent.png` });
    }
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByText('Enregistré').first().waitFor();
    await page.goto(`${s.world.url}${at}/connections`);
    await page.getByRole('button', { name: 'Retirer Sandbox' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Retirer', exact: true }).click();
    await page.getByRole('button', { name: 'Préparer une sandbox' }).waitFor();
    await page.goto(`${s.world.url}${at}/agents/${agents[0].id}?show=sheet`);
    await page.getByText('Machine retirée').waitFor();
    await page.getByRole('button', { name: 'Changer où il pense' }).click();
    await page.getByText('Cet agent attend : sa machine a été retirée.').waitFor();
    expect(s.complaints.splice(0)).toEqual([]);
  });

  it('9. connects a computer with one line, and says when it is there', async () => {
    const max = await s.world.person('max', 'en');
    const { at } = await s.company(max);
    const page = await s.open(`${at}/connections`, { as: max, lang: 'en', size: PHONE });
    expect(await page.getByRole('button', { name: 'Prepare a sandbox' }).count()).toBe(0);
    await page.getByRole('button', { name: 'Connect my computer' }).click();
    const box = page.getByRole('dialog');
    await box.getByLabel('Its name').fill('Laptop');
    await box.getByRole('button', { name: 'Both' }).click();
    await box.getByRole('button', { name: 'See the command' }).click();
    const line = await box.getByLabel('Suscito command').inputValue();
    expect(line).toMatch(/^npx -y "\S+\/machine\.tgz\?v=\S+" \S+ \S+ antigravity,codex$/);
    if (shots) await page.screenshot({ path: `${shots}/places-command-phone.png` });
    const machine = startMachine({
      server: s.world.url,
      token: line.split(' ')[4]!,
      agents: [standIn({}, 'antigravity'), standIn({}, 'codex')],
    });
    await box.getByText('Ready to work').waitFor();
    await box.getByRole('button', { name: 'Close' }).first().click();
    if (shots) await page.screenshot({ path: `${shots}/places-phone.png` });
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(wide).toBeLessThanOrEqual(0);
    await machine.stop();
    await page.getByText('Off: the work waits').waitFor();
    expect(s.complaints.splice(0)).toEqual([]);
  });
});
