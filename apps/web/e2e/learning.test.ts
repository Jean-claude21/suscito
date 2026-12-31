import { mkdir } from 'node:fs/promises';
import { inSystem } from '@kete/core';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { until } from '../../server/test/world.ts';
import { createStage, type Person, PHONE, type Stage, written } from './stage.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
let s: Stage;
let ada: Person;
let bob: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let nora: string;
let model: string;
let skill: string;
let page: Page;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};
const change = (ops: object[]) => ada.post(`${c.api}/changes`, { ops });
const asked = () =>
  until(async () =>
    ((await ada.get(`${c.api}/requests`)).body as any[]).find((r) => r.kind === 'skill'),
  );
const later = async () => {
  await inSystem(s.world.db, (tx) =>
    tx.query(`update runs set not_before = now() where learns is not null and state = 'ready'`),
  );
  await s.world.engine.start();
};
/** The agent fills an order by following its skill, then a person corrects it. */
const corrected = async (title: string, days: number) => {
  const made = await change([{ kind: 'record.create', model, values: { title } }]);
  const { id } = made.body.effects[0];
  await until(
    async () => (await ada.get(`${c.api}/records/${id}`)).body.values.delai !== undefined,
  );
  await change([{ kind: 'record.update', record: id, values: { delai: days } }]);
};
const card = (p = page) => p.getByRole('article').first();
const box = (p = page) => p.getByRole('dialog').last();
const wide = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  bob = await s.world.person('bob', 'fr');
  c = await s.company(ada);
  await s.world.join(c.api, ada, bob, 'member');
  nora = (await ada.get(`${c.api}/work`)).body.agents.find(
    (a: any) => a.definition.name === 'Nora',
  ).id;
  const fields = [
    { kind: 'text', key: 'title', label: 'Nom' },
    { kind: 'number', key: 'delai', label: 'Délai', unit: 'jours' },
  ];
  model = (await change([{ kind: 'model.create', name: 'Commande', fields }])).body.effects[0].id;
  skill = (
    await ada.post(`${c.api}/skills`, {
      name: 'Préparer une commande',
      about: 'Quand une commande arrive.',
      text: '1. Lire la commande.\n2. Annoncer un délai de 10 jours.',
      to: `agent:${nora}`,
    })
  ).body.id;
  await ada.post(`${c.api}/attributions`, {
    definition: {
      name: 'Remplir la commande',
      purpose: [
        'DO open_skill {"skill":"Préparer une commande"}',
        'DO save_record {"record":"RECORD","values":{"delai":"KNOWN"}}',
        'DO publish_result {"said":"fait"}',
      ].join('\n'),
      holder: { kind: 'agent', id: nora },
      wake: { start: { on: 'record', model, change: 'created' } },
      result: { fact: 'remplie', fields: [{ kind: 'text', key: 'said', label: 'Dit' }] },
    },
  });
  await s.world.machine(ada);
  await corrected('Chaise en chêne', 15);
  await corrected('Table basse', 15);
  await later();
  page = await s.open(`${c.at}/requests/${(await asked()).id}`, { as: ada });
});
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('a proposal says what would change, why, and what was corrected', async () => {
  await card().getByText('Ce qui changerait').waitFor();
  await card().getByText('Always Délai 15', { exact: true }).waitFor();
  await card().getByText('10 jours').waitFor();
  await card().getByText('Suivie par : Nora.').waitFor();
  await shot(page, 'proposal');
});

test('tried on past works, it says what would no longer be corrected', async () => {
  await card().getByRole('button', { name: 'Essayer sur d’anciens travaux' }).focus();
  await page.keyboard.press('Enter');
  await card()
    .getByText('2 corrections sur 2 ne seraient plus à faire.')
    .waitFor({ timeout: 20_000 });
  await card().getByRole('link', { name: 'Chaise en chêne', exact: true }).waitFor();
  await shot(page, 'tried');
  await card().getByRole('link', { name: 'Chaise en chêne', exact: true }).click();
  await page.getByText('Essai à blanc.').waitFor();
  await shot(page, 'trial');
  await page.goBack();
});

test('who only follows it reads, and does not decide', async () => {
  const { id } = await asked();
  const his = await s.open(`${c.at}/requests/${id}`, { as: bob });
  await card(his).getByText('Ce qui changerait').waitFor();
  expect(await card(his).getByRole('button', { name: 'Changer la compétence' }).count()).toBe(0);
  await his.close();
});

test('on a phone in English, in the dark, it fits', async () => {
  const { id } = await asked();
  for (const theme of ['light', 'dark']) {
    const phone = await s.open(`${c.at}/requests/${id}`, {
      as: ada,
      size: PHONE,
      lang: 'en',
      theme,
    });
    await card(phone).getByText('What would change').waitFor();
    await card(phone).getByText('2 of 2 corrections would no longer be needed.').waitFor();
    await shot(phone, `phone-${theme}`);
    expect(await wide(phone)).toBeLessThanOrEqual(0);
    await phone.close();
  }
});

test('corrected then accepted, the skill has its next version, and one goes back', async () => {
  await card().getByRole('button', { name: 'Corriger le texte' }).click();
  const field = card().getByRole('textbox', { name: 'Comment s’y prendre' });
  await card().locator('.cm-content').waitFor();
  expect(await written(field)).toContain('Always Délai 15');
  await field.press('Control+End');
  await page.keyboard.type(' jours.');
  await card().getByRole('button', { name: 'Changer la compétence' }).click();
  await page.getByText('La compétence a été changée.').waitFor();
  await shot(page, 'decided');

  await page.goto(`${s.world.url}${c.at}/agents/${nora}?beside=about`);
  await page.getByRole('button', { name: /^Préparer une commande/ }).click();
  await box().getByText('Version 2 : pas encore suivie.').waitFor();
  await box().getByText('Depuis le début : 2 corrigés sur 2.').waitFor();
  await shot(page, 'skill');
  await box().getByText('Version 2, celle d’aujourd’hui').scrollIntoViewIfNeeded();
  await shot(page, 'versions');
  await box().getByRole('button', { name: 'Voir la différence' }).click();
  await box().getByText('Ce qui a changé depuis la version 1.').waitFor();
  await shot(page, 'difference');
  await box().getByRole('button', { name: 'Revenir à cette version' }).click();
  await page.getByRole('dialog').first().waitFor({ state: 'detached' });
  const is = (await ada.get(`${c.api}/skills/${skill}`)).body;
  expect(is).toMatchObject({ version: 3, text: expect.not.stringContaining('Always') });
});

test('declined with a reason; the case says that the agent learned', async () => {
  await corrected('Banc', 12);
  await later();
  const { id, case: matter } = await asked();
  await page.goto(`${s.world.url}${c.at}/requests/${id}`);
  await card().getByRole('button', { name: 'Ne pas changer' }).click();
  await card()
    .getByLabel(/Pourquoi/)
    .fill('Ce client était pressé.');
  await shot(page, 'decline');
  await card().getByRole('button', { name: 'Ne pas changer' }).click();
  await page.getByText(/Ce client était pressé/).waitFor();
  await page.goto(`${s.world.url}${c.at}/cases/${matter}`);
  await page.getByText('Apprend de vos corrections').waitFor();
  await shot(page, 'case');
});

test('an agent that knew nothing writes a first skill; one makes it one’s own, and gives it', async () => {
  const lou = (await ada.post(`${c.api}/agents`, { definition: { name: 'Lou' } })).body.id;
  const fields = [
    { kind: 'text', key: 'title', label: 'Nom' },
    { kind: 'number', key: 'jours', label: 'Jours', unit: 'jours' },
  ];
  const made = await change([{ kind: 'model.create', name: 'Colis', fields }]);
  const parcel = made.body.effects[0].id;
  await ada.post(`${c.api}/attributions`, {
    definition: {
      name: 'Prévoir le colis',
      purpose:
        'DO save_record {"record":"RECORD","values":{"jours":2}}\nDO publish_result {"said":"fait"}',
      holder: { kind: 'agent', id: lou },
      wake: { start: { on: 'record', model: parcel, change: 'created' } },
      result: { fact: 'prevu', fields: [{ kind: 'text', key: 'said', label: 'Dit' }] },
    },
  });
  const one = await change([{ kind: 'record.create', model: parcel, values: { title: 'Lampe' } }]);
  const { id } = one.body.effects[0];
  const jours = async () => (await ada.get(`${c.api}/records/${id}`)).body.values.jours;
  await until(async () => (await jours()) === 2);
  await change([{ kind: 'record.update', record: id, values: { jours: 6 } }]);
  await later();
  const first = await until(async () =>
    ((await ada.get(`${c.api}/requests`)).body as any[]).find((r) => r.body.first),
  );
  const at = `${c.at}/requests/${first.id}`;
  await page.goto(`${s.world.url}${at}`);
  await card()
    .getByText('Elle sera donnée à Lou, qui la suivra dès son prochain travail.')
    .waitFor();
  await card().getByText('Quand s’en servir').waitFor();
  expect(
    await card()
      .getByRole('button', { name: /Essayer/ })
      .count(),
  ).toBe(0);
  await shot(page, 'first');
  for (const theme of ['light', 'dark']) {
    const phone = await s.open(at, { as: ada, size: PHONE, lang: 'en', theme });
    await card(phone).getByRole('button', { name: 'Give it this skill' }).waitFor();
    await shot(phone, `first-phone-${theme}`);
    expect(await wide(phone)).toBeLessThanOrEqual(0);
    await phone.close();
  }
  await card().getByRole('button', { name: 'Corriger le texte' }).focus();
  await page.keyboard.press('Enter');
  // A name that is taken is said, and nothing written is lost.
  const name = card().getByRole('textbox', { name: 'Nom de la compétence' });
  await name.fill('Préparer une commande');
  await card().getByRole('button', { name: 'Lui donner cette compétence' }).click();
  await card().getByRole('alert').waitFor();
  await shot(page, 'first-taken');
  expect(s.complaints.splice(0).join()).toContain('409');
  await name.fill('Prévoir un colis');
  await card().getByRole('button', { name: 'Lui donner cette compétence' }).click();
  await page.getByText('La compétence a été écrite et donnée.').waitFor();
  await shot(page, 'first-given');
  await page.goto(`${s.world.url}${c.at}/agents/${lou}?show=sheet`);
  await page.getByRole('button', { name: /^Prévoir un colis/ }).waitFor();
});
