import { inSystem } from '@kete/core';
import { mkdir } from 'node:fs/promises';
import type { Locator, Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let page: Page;
let phone: Page;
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
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  c = await s.company(ada);
  await s.world.machine(ada);
  await ada.post(`${c.api}/messages`, {
    from: 'zoe@example.org',
    subject: 'Devis en attente',
    text: 'Bonjour, où en est mon devis ?',
  });
  [page, phone] = await Promise.all([
    s.open(`${c.at}/today`, { as: ada }),
    s.open(`${c.at}/today`, { as: ada, size: PHONE, theme: 'dark' }),
  ]);
}, 90_000);
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('6 and 8. it is asked for from the first page, with the keyboard alone', async () => {
  const ask = page.getByRole('button', { name: /Recevoir le point/ });
  await ask.waitFor();
  await shot(page, 'today-none');
  await ask.focus();
  await page.keyboard.press('Enter');
  await page.getByLabel('Ce que vous voulez y trouver').fill('Ce qui est en retard');
  await page.getByLabel('Qui s’en charge').selectOption({ label: 'Nora' });
  await page.getByText('Semaine', { exact: true }).click();
  await page.getByRole('button', { name: 'lundi' }).click();
  expect(await page.getByRole('button', { name: 'Enregistrer' }).isDisabled()).toBe(true);
  await page.getByRole('button', { name: 'lundi' }).click();
  await shot(page, 'setting');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page
    .getByRole('region', { name: 'Le point de Nora' })
    .getByText(/Prochain/)
    .waitFor();
});

test('1, 4, 5. it comes, leads to what it tells, is acted on and judged', async () => {
  const models = (await ada.get(`${c.api}/models`)).body;
  await ada.post(`${c.api}/changes`, {
    ops: [{ kind: 'record.create', model: models[0].id, values: { title: 'Zoé Martin' } }],
  });
  await page.getByRole('link', { name: 'Ouvrir' }).first().click();
  await page.getByRole('button', { name: 'Le demander maintenant' }).click();
  await page.getByText(/^Told: true/).waitFor();
  await page.goto(`${s.world.url}${c.at}/today`);
  await phone.reload();
  for (const p of [page, phone])
    await p
      .getByRole('region', { name: /Le point de/ })
      .getByText(/Zoé Martin/)
      .waitFor();
  await shot(page, 'today');
  await shot(phone, 'today-phone');
  await fits(page);

  const card = page.getByRole('region', { name: /Le point de/ });
  await card.getByRole('button', { name: 'Pas utile' }).click();
  await phone.getByRole('button', { name: 'Pas utile', pressed: true }).waitFor();
  await card.getByRole('button', { name: 'Relancer' }).first().click();
  await page.waitForURL('**/agents/*');
  await page.getByText(/You said: Relancer/).waitFor();
  // Asked once: it says so, and is not a button any more.
  expect(await page.getByRole('button', { name: 'Relancer' }).count()).toBe(0);
  await shot(page, 'talk');
  await fits(page);
  await page
    .getByRole('link', { name: /Zoé Martin/ })
    .first()
    .click();
  await page.waitForURL('**/base/**');
});

test('027. in between, it tells of a problem; twice not useful, it stops and says so', async () => {
  const at = `${s.world.url}${c.at}`;
  await page.goto(`${at}/today`);
  await page.getByRole('link', { name: 'Ouvrir' }).first().click();
  await page.getByRole('complementary').getByRole('button', { name: 'Nora' }).click();
  await page.getByRole('button', { name: /Chaque lundi à 8 h/ }).click();
  await page.getByRole('checkbox', { name: /entre deux points/ }).focus();
  await page.keyboard.press('Space');
  await shot(page, 'between');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });

  const bob = await s.world.person('bob');
  await s.world.join(c.api, ada, bob, 'member');
  const model = (await ada.get(`${c.api}/models`)).body[0].id;
  const alert = async (title: string) => {
    await bob.post(`${c.api}/changes`, {
      ops: [{ kind: 'record.create', model, values: { title } }],
    });
    await s.world.engine.settle();
    await inSystem(s.world.db, (tx) =>
      tx.query(`update briefings set watch_at = now() - interval '1 second'
        where watch_at is not null`),
    );
    await s.world.engine.start();
    await page.goto(`${at}/today`);
    const card = page.getByRole('region', { name: /Le point de/ });
    await card.getByText(new RegExp(title)).first().waitFor();
    return card;
  };
  /** Judged for good before going on: leaving the page would lose it on its way. */
  const judge = async (card: Locator) => {
    const button = card.getByRole('button', { name: 'Pas utile' }).first();
    const [kept] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/judge')),
      button.click(),
    ]);
    expect(kept.status()).toBe(204);
  };
  const first = await alert('Wrong date');
  await first.getByText('À regarder').waitFor();
  await phone.goto(`${at}/today`);
  await phone.getByText(/Wrong date/).waitFor();
  await shot(page, 'alert');
  await shot(phone, 'alert-phone');
  await fits(page);
  await judge(first);
  // On the other screen: here it shows before it is written.
  await phone.getByRole('button', { name: 'Pas utile', pressed: true }).first().waitFor();
  const second = await alert('Wrong amount');
  await judge(second);
  await second.getByText(/ne vous prévient plus/).waitFor();
  await shot(page, 'hushed');
  await page.getByRole('link', { name: 'Ouvrir' }).first().click();
  await page
    .getByText(/ne vous prévient plus/)
    .first()
    .waitFor();
  await shot(page, 'hushed-talk');
  await page.getByRole('button', { name: 'Rallumer' }).first().click();
  await page
    .getByText(/ne vous prévient plus/)
    .first()
    .waitFor({ state: 'detached' });
});

test('6. it is changed, then stopped, beside the agent', async () => {
  await page.goto(`${s.world.url}${c.at}/today`);
  await page.getByRole('link', { name: 'Ouvrir' }).first().click();
  await page.getByRole('complementary').getByRole('button', { name: 'Nora' }).click();
  await page.getByRole('button', { name: /Chaque lundi à 8 h/ }).click();
  await page.getByText('Jour', { exact: true }).click();
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('button', { name: /Chaque jour à 8 h/ }).waitFor();
  await shot(page, 'beside');
  await page.getByRole('button', { name: /Chaque jour à 8 h/ }).click();
  await page.getByRole('button', { name: 'Retirer' }).click();
  await page.getByRole('button', { name: /Recevoir le point/ }).waitFor();
  expect((await ada.get(`${c.api}/briefings`)).body).toEqual([]);
});
