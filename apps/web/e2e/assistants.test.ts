import { createHash, randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let company: string;
let page: Page;
/** The program that asks: where a person is sent back. */
let program: Server;
let back: string;
const came: URL[] = [];
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(250);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
const fits = async (p: Page) => {
  for (const width of [DESK.width, 1024, PHONE.width]) {
    await p.setViewportSize({ width, height: 850 });
    const over = await p.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('dialog')].map(
        (e) => e.scrollWidth - e.clientWidth,
      ),
    );
    expect(Math.max(...over)).toBeLessThanOrEqual(0);
  }
  await p.setViewportSize(DESK);
};
const verifier = randomBytes(32).toString('base64url');
async function asking() {
  const { body } = await s.world.call('', 'POST', '/oauth/register', {
    client_name: 'Assistant de poche',
    redirect_uris: [back],
  });
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: body.client_id,
    redirect_uri: back,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    state: 'abc',
  });
  return `${s.world.url}/oauth/authorize?${query}`;
}

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  company = (await ada.post('/v1/companies', { name: 'Maison' })).body.id;
  program = createServer((q, a) => {
    if (q.url?.startsWith('/back')) came.push(new URL(q.url, back));
    a.end('<title>Assistant</title>');
  });
  await new Promise<void>((ok) => program.listen(0, '127.0.0.1', ok));
  back = `http://127.0.0.1:${(program.address() as AddressInfo).port}/back`;
  page = await s.open('/', { as: ada });
}, 90_000);
afterAll(async () => {
  program?.close();
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('a person sees who asks and how far, says yes, and is sent back', async () => {
  await page.goto(await asking());
  await page
    .getByRole('heading', { name: 'Assistant de poche veut entrer dans Suscito' })
    .waitFor();
  await page.getByText('La demande vient d’un programme de cet ordinateur.').waitFor();
  await shot(page, 'allow');
  await fits(page);
  // By the keyboard alone.
  await page.getByRole('radio', { name: 'Proposer' }).focus();
  await page.keyboard.press('ArrowDown');
  expect(await page.getByRole('radio', { name: 'Agir pour vous' }).isChecked()).toBe(true);
  await page.keyboard.press('Enter');
  await page.waitForURL(`${back}?*`);
  expect(came.length).toBe(1);
  expect(came[0]!.searchParams.get('state')).toBe('abc');
  const answer = await fetch(`${s.world.url}/oauth/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: came[0]!.searchParams.get('code')!,
      code_verifier: verifier,
      redirect_uri: back,
    }),
  });
  expect(answer.status).toBe(200);
});

test('no is no, and a broken request says so without sending anyone away', async () => {
  await page.goto(await asking());
  await page.getByRole('button', { name: 'Refuser' }).click();
  await page.waitForURL(`${back}?*`);
  expect(came.length).toBe(2);
  expect(came[1]!.searchParams.get('error')).toBe('access_denied');
  await page.goto(`${s.world.url}/allow?client_id=x`);
  await page.getByRole('heading', { name: 'Cette demande n’est pas valable' }).waitFor();
  s.complaints.length = 0;
});

test('in Connections: who was let in, one more by key, and one taken away', async () => {
  await page.goto(`${s.world.url}/c/${company}/connections`);
  await page.getByText('Assistant de poche').waitFor();
  await shot(page, 'connections');
  await page.getByRole('button', { name: 'Relier un assistant' }).click();
  const dialog = page.getByRole('dialog', { name: 'Relier un assistant' });
  expect(await dialog.getByLabel('Adresse à donner').inputValue()).toBe(`${s.world.url}/mcp`);
  await shot(page, 'add');
  await dialog.getByRole('button', { name: 'Mon programme demande une clé' }).click();
  await dialog.getByLabel('Son nom').fill('Script du soir');
  await dialog.getByRole('radio', { name: 'Agir pour vous' }).check();
  await shot(page, 'key');
  await fits(page);
  await dialog.getByRole('button', { name: 'Créer la clé' }).click();
  const key = await dialog.getByRole('textbox', { name: 'Clé', exact: true }).inputValue();
  expect(key).toMatch(/^sa_/);
  await shot(page, 'key-made');
  await page.keyboard.press('Escape');

  // What it says carries its name, for the person as for who reads.
  const bob = await s.world.person('bob', 'fr');
  await s.world.join(`/v1/c/${company}`, ada, bob, 'member');
  const answer = await fetch(`${s.world.url}/mcp`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}` },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'talk_to', arguments: { to: bob.id, text: 'Le point est à 15 h.' } },
    }),
  });
  const told = (await answer.json()) as { result: { content: { text: string }[] } };
  const { address } = JSON.parse(told.result.content[0]!.text) as { address: string };
  await page.goto(address);
  await page.getByText('avec Script du soir').waitFor();
  await shot(page, 'talk');

  await page.goto(`${s.world.url}/c/${company}/connections`);
  await page.getByRole('button', { name: 'Retirer Script du soir' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Retirer' }).click();
  await page.getByText('Script du soir').waitFor({ state: 'detached' });
});

test('in English, in the dark, on a phone', async () => {
  const eve = await s.world.person('eve', 'en');
  await eve.post('/v1/companies', { name: 'House' });
  const phone = await s.open('/', { as: eve, size: PHONE, lang: 'en', theme: 'dark' });
  await phone.goto(await asking());
  await phone.getByRole('heading', { name: 'Assistant de poche wants to enter Suscito' }).waitFor();
  await shot(phone, 'allow-phone');
  await phone.goto(`${s.world.url}/open`);
  await phone.waitForURL(/today/);
  await phone.goto(phone.url().replace('today', 'connections'));
  await phone.getByRole('heading', { name: 'Your assistants' }).scrollIntoViewIfNeeded();
  await shot(phone, 'connections-phone');
});
