import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { until } from '../../server/test/world.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
let s: Stage;
let ada: Person;
let bob: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let model: string;
let step: string;
let page: Page;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};
const change = (ops: object[]) => ada.post(`${c.api}/changes`, { ops });
const asked = async (kind: string) =>
  ((await ada.get(`${c.api}/requests`)).body as any[]).filter((r) => r.kind === kind);
/** So many works, each read and accepted when it is shown. How many were. */
const works = async (n: number, title: string) => {
  let shown = 0;
  for (let i = 1; i <= n; i++) {
    const name = `${title} ${i}.`;
    const values = { title: name };
    const made = await change([{ kind: 'record.create', model, values }]);
    const matter = await until(async () => {
      const all = (await ada.get(`${c.api}/cases?kind=case`)).body as any[];
      const one = all.find((x) => x.title.includes(name));
      const body = one && (await ada.get(`${c.api}/cases/${one.id}`)).body;
      return ['asked', 'done'].includes(body?.runs[0]?.state) && body;
    });
    const waits = matter.requests.find((r: any) => r.kind === 'result');
    if (waits) {
      shown++;
      if (title === 'Banc') return waits.id as string;
      await ada.post(`${c.api}/requests/${waits.id}`, { do: 'accept' });
    } else if (title === 'Faux') {
      const { id } = made.body.effects[0];
      await change([{ kind: 'record.update', record: id, values: { delai: 9 } }]);
    }
  }
  return shown;
};
const card = (p = page) => p.getByRole('article').first();
const wide = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  bob = await s.world.person('bob', 'fr');
  c = await s.company(ada);
  await s.world.join(c.api, ada, bob, 'member');
  const { agents } = (await ada.get(`${c.api}/work`)).body;
  const nora = agents.find((a: any) => a.definition.name === 'Nora').id;
  const fields = [
    { kind: 'text', key: 'title', label: 'Nom' },
    { kind: 'number', key: 'delai', label: 'Délai', unit: 'jours' },
  ];
  model = (await change([{ kind: 'model.create', name: 'Commande', fields }])).body.effects[0].id;
  step = (
    await ada.post(`${c.api}/attributions`, {
      definition: {
        name: 'Remplir la commande',
        purpose: [
          'DO save_record {"record":"RECORD","values":{"delai":3}}',
          'DO publish_result {"said":"fait"}',
        ].join('\n'),
        holder: { kind: 'agent', id: nora },
        wake: { start: { on: 'record', model, change: 'created' } },
        result: {
          fact: 'remplie',
          fields: [{ kind: 'text', key: 'said', label: 'Dit' }],
          review: true,
        },
      },
    })
  ).body.id;
  await s.world.machine(ada);
  await works(3, 'Chaise');
}, 60_000);
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('the work says how many were looked at', async () => {
  page = await s.open(`${c.at}/diagram/${step}`, { as: ada });
  await page.getByText('3 travaux regardés sur 10.').waitFor();
  await page.getByText('3 travaux regardés sur 10.').scrollIntoViewIfNeeded();
  await shot(page, 'count');
});

test('after ten, a person reads what it changes', async () => {
  await works(7, 'Table');
  const { id } = await until(async () => (await asked('trust'))[0]);
  await page.getByRole('link', { name: /à vous de décider/ }).waitFor();
  await page.goto(`${s.world.url}${c.at}/requests/${id}`);
  await card().getByText('Ce qui ne vous sera plus demandé').waitFor();
  await card().getByText('aucun n’a été corrigé').waitFor();
  await card().getByText('Relire son résultat avant la suite').waitFor();
  await shot(page, 'asked');
  for (const theme of ['light', 'dark']) {
    const phone = await s.open(`${c.at}/requests/${id}`, {
      as: ada,
      size: PHONE,
      lang: 'en',
      theme,
    });
    await card(phone).getByText('What you will no longer be asked').waitFor();
    await shot(phone, `phone-${theme}`);
    expect(await wide(phone)).toBeLessThanOrEqual(0);
    await phone.close();
  }
  const his = await s.open(`${c.at}/requests/${id}`, { as: bob });
  await card(his).getByText('Ce qui ne vous sera plus demandé').waitFor();
  expect(await card(his).getByRole('button', { name: 'Ne plus demander' }).count()).toBe(0);
  await his.close();
}, 60_000);

test('accepted at the keyboard, one is still shown, and says why', async () => {
  await card().getByRole('button', { name: 'Ne plus demander' }).focus();
  await page.keyboard.press('Enter');
  await page.getByText('Il ne demande plus pour ce travail.').first().waitFor();
  const id = await works(60, 'Banc');
  await page.goto(`${s.world.url}${c.at}/requests/${id}`);
  await card().getByText('Celui-ci vous est montré pour vérifier.').waitFor();
  await shot(page, 'shown');
}, 90_000);

test('corrected twice, it asks again by itself, and the history says so', async () => {
  await page.goto(`${s.world.url}${c.at}/diagram/${step}`);
  await page.getByRole('button', { name: 'Redemander', exact: true }).waitFor();
  await page.getByText('Ce qui n’est plus demandé').scrollIntoViewIfNeeded();
  await shot(page, 'alone');
  const state = async () => (await ada.get(`${c.api}/attributions/${step}/trust`)).body.trust.state;
  while ((await state()) === 'alone') await works(1, 'Faux');
  await page.getByText('0 travail regardé sur 10.').waitFor();
  await page.goto(`${s.world.url}${c.at}/history`);
  await page.getByText(/demande de nouveau pour/).waitFor();
  // How many works it took is drawn: the older line may be a page further.
  const given = page.getByText(/laisse faire/);
  const older = page.getByRole('button', { name: 'Voir plus ancien' });
  while (!(await given.count())) {
    await given.or(older).first().waitFor();
    if (await older.isEnabled().catch(() => false)) await older.click();
  }
  await shot(page, 'history');
}, 60_000);
