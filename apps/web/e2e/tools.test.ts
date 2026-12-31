/* eslint-disable @typescript-eslint/no-explicit-any -- what the server answers is read as it comes */
import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createService, type Service } from '../../server/test/service.ts';
import { until } from '../../server/test/world.ts';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let page: Page;
let phone: Page;
let nora: string;
let signed: Service;
let keyed: Service;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(250);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
async function fits(p: Page) {
  for (const width of [DESK.width, 1024, PHONE.width]) {
    await p.setViewportSize({ width, height: 850 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0);
  }
  await p.setViewportSize(DESK);
}

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  [s, signed, keyed] = await Promise.all([
    createStage(),
    createService('sign-in'),
    createService('key'),
  ]);
  ada = await s.world.person('ada', 'fr');
  c = await s.company(ada);
  await s.world.machine(ada);
  const { agents } = (await ada.get(`${c.api}/work`)).body;
  nora = agents.find((a: any) => a.definition.name === 'Nora').id;
  [page, phone] = await Promise.all([
    s.open(`${c.at}/connections`, { as: ada }),
    s.open(`${c.at}/connections`, { as: ada, size: PHONE, theme: 'dark' }),
  ]);
}, 90_000);
afterAll(async () => {
  signed?.stop();
  keyed?.stop();
  await s?.stop();
  // One key was missing, on purpose.
  expect(s?.complaints.filter((said) => !said.includes('422'))).toEqual([]);
});

const other = async (url: string, name: string, key?: string) => {
  await page.getByRole('button', { name: 'Relier un service' }).click();
  await page.getByRole('button', { name: 'Notion' }).waitFor();
  await page.getByRole('button', { name: 'Un autre service' }).click();
  await page.getByLabel('Adresse de son serveur MCP').fill(url);
  await page.getByLabel('Nom, pour le reconnaître').fill(name);
  if (key) await page.getByLabel('Clé, s’il en demande une').fill(key);
  await page.getByRole('button', { name: 'Relier', exact: true }).click();
};

test('1. a service is connected on its own page, or with a key', async () => {
  await phone.getByRole('button', { name: 'Relier un service' }).click();
  await phone.getByRole('button', { name: 'Notion' }).waitFor();
  await shot(phone, 'connect-phone');
  await phone.getByRole('button', { name: 'Un autre service' }).click();
  await shot(phone, 'other-phone');
  await phone.keyboard.press('Escape');

  await other(signed.url, 'Carnet');
  // Gone to the service, and back.
  await page.getByText('Carnet est relié.').waitFor();
  await page.getByText('Ajouter une note').or(page.getByText('Add a note')).first().waitFor();
  await shot(page, 'settings');
  await fits(page);
  await page.setViewportSize(PHONE);
  await shot(page, 'settings-narrow');
  await page.setViewportSize(DESK);
  await page.keyboard.press('Escape');
  await until(async () => !page.url().includes('linked'));

  await other(keyed.url, 'Boutique');
  await page.getByText('Ce service demande une clé.').waitFor();
  await shot(page, 'key-needed');
  await page.getByLabel('Clé, s’il en demande une').fill('a-secret-key');
  await page.keyboard.press('Enter');
  const all = page.getByRole('group', { name: 'Pour qui ?' });
  await all.getByRole('button', { name: 'Toute l’entreprise' }).click();
  await page.getByText('c’est à vous que chaque écriture est demandée').waitFor();
  await page.keyboard.press('Escape');
  await page.getByText('Toute l’entreprise').waitFor();
  await shot(page, 'services');
  await fits(page);
  await phone.reload();
  await phone.getByText('Boutique', { exact: true }).waitFor();
  await shot(phone, 'services-phone');
});

test('3. a writing is read, accepted, and its answer told', async () => {
  const { body } = await ada.get(`${c.api}/tools`);
  const id = body.find((x: any) => x.name === 'Carnet').id;
  const input = { text: 'Rappeler l’imprimeur lundi, pour les affiches de la rentrée.' };
  const talk = await ada.post(`${c.api}/talks`, {
    with: [{ kind: 'agent', id: nora }],
    text: `USE use_tool ${JSON.stringify({ connection: id, tool: 'add_note', input })}`,
  });
  await Promise.all([
    page.goto(s.world.url + `${c.at}/talks/${talk.body.id}`),
    phone.goto(s.world.url + `${c.at}/talks/${talk.body.id}`),
  ]);
  const card = page.getByRole('article', { name: 'Carnet : Add a note ?' });
  await card.getByText('Voici ce qui part vers Carnet').waitFor();
  await card.getByText('Rappeler l’imprimeur lundi').waitFor();
  await card.getByRole('button', { name: 'Changer ceci' }).click();
  await card.getByLabel('Que doit changer Nora ?').waitFor();
  expect(await card.getByRole('button', { name: 'Corriger moi-même' }).count()).toBe(0);
  await page.keyboard.press('Escape');
  await shot(page, 'asked');
  await phone.getByText('Voici ce qui part vers Carnet').first().waitFor();
  await shot(phone, 'asked-phone');
  await fits(page);
  await card.getByRole('button', { name: 'Accepter' }).click();
  await until(async () => signed.wrote.length === 1);
  await page.getByText('I received: Accepted').waitFor();
  await shot(page, 'done');

  await page.goto(s.world.url + `${c.at}/connections`);
  await page.getByRole('button', { name: 'Régler Carnet' }).click();
  await page.getByText('Derniers usages').scrollIntoViewIfNeeded();
  await page.getByText('Nora · Add a note').waitFor();
  await shot(page, 'uses');
  await page.getByRole('button', { name: 'Retirer ce service' }).click();
  await page.getByRole('button', { name: 'Retirer', exact: true }).click();
  await page.getByRole('button', { name: 'Régler Carnet' }).waitFor({ state: 'detached' });
});
