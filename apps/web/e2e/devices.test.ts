import { mkdir } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createTestDevice, type TestDevice, until } from '../../server/test/world.ts';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let c: Awaited<ReturnType<Stage['company']>>;
let phone: Page;
let carried: TestDevice;
const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => {
  if (!shots) return;
  await p.waitForTimeout(250);
  await p.screenshot({ path: `${shots}/${name}.png` });
};
/** The browsers of the trials have no service to carry notices: this one stands for it. */
async function carry(page: Page, device: TestDevice) {
  await page.context().grantPermissions(['notifications']);
  await page.addInitScript((given) => {
    const kept = () => {
      if (!localStorage.getItem('trial')) return null;
      return {
        endpoint: given.endpoint,
        toJSON: () => given,
        unsubscribe: () => Promise.resolve(localStorage.removeItem('trial')),
      } as unknown as PushSubscription;
    };
    PushManager.prototype.getSubscription = () => Promise.resolve(kept());
    PushManager.prototype.subscribe = () => {
      localStorage.setItem('trial', 'yes');
      return Promise.resolve(kept()!);
    };
  }, device.subscription);
}

beforeAll(async () => {
  if (shots) await mkdir(shots, { recursive: true });
  [s, carried] = await Promise.all([createStage(), createTestDevice()]);
  ada = await s.world.person('ada', 'fr');
  c = await s.company(ada);
  await s.world.machine(ada);
  await ada.post(`${c.api}/messages`, {
    from: 'zoe@example.org',
    subject: 'Zéro',
    text: 'Bonjour',
  });
  await until(async () => (await ada.get(`${c.api}/requests`)).body.length === 1);
  phone = await s.open('/legal/cookies', { as: ada, size: PHONE, theme: 'dark' });
  await carry(phone, carried);
}, 90_000);
afterAll(async () => {
  await carried?.stop();
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

test('1. the browser finds what it takes to install it, and it opens where one was', async () => {
  const cdp = await phone.context().newCDPSession(phone);
  const { url, errors, data } = await cdp.send('Page.getAppManifest');
  expect(url).toContain('/app.webmanifest');
  expect(errors).toEqual([]);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  // The browsers of the trials keep nothing, as a private window: nothing else is missing.
  expect(installabilityErrors.map((e) => e.errorId).filter((e) => e !== 'in-incognito')).toEqual(
    [],
  );
  for (const { src } of (JSON.parse(data!) as { icons: { src: string }[] }).icons)
    expect((await fetch(s.world.url + src)).headers.get('content-type')).toBe('image/png');
  await phone.goto(`${s.world.url}/open`);
  await phone.waitForURL(`**${c.at}/today`);
});

test('2 and 7. a phone is asked once, and is told at once that it works', async () => {
  const tell = phone.getByRole('button', { name: 'Me prévenir sur cet appareil' });
  await tell.waitFor();
  await shot(phone, 'invite');
  await tell.focus();
  await phone.keyboard.press('Enter');
  await tell.waitFor({ state: 'detached' });
  expect(await until(async () => carried.got[0]?.notice)).toMatchObject({ title: 'C’est prêt' });
  const { devices } = (await ada.get('/v1/me/devices')).body as { devices: { name: string }[] };
  expect(devices).toHaveLength(1);
  expect(devices[0]!.name).toContain('Chrome');
});

test('3, 4 and 6. away, it is told; a press leads to the very place', async () => {
  // The page is open and looked at: nothing is sent.
  await ada.post(`${c.api}/messages`, { from: 'zoe@example.org', subject: 'Un', text: 'Bonjour' });
  await until(async () => (await ada.get(`${c.api}/requests`)).body.length === 2);
  await s.world.engine.settle();
  expect(carried.got).toHaveLength(1);
  // Closed, it is.
  await phone.goto(`${s.world.url}/legal/cookies`);
  await ada.post(`${c.api}/messages`, {
    from: 'zoe@example.org',
    subject: 'Deux',
    text: 'Bonjour',
  });
  const notice = await until(async () => carried.got[1]?.notice);
  expect(notice.path).toMatch(new RegExp(`^${c.at}/requests/`));

  await phone.goto(`${s.world.url}${c.at}/today`);
  const worker =
    phone.context().serviceWorkers()[0] ?? (await phone.context().waitForEvent('serviceworker'));
  const shown = await worker.evaluate(async (given) => {
    /* eslint-disable @typescript-eslint/no-explicit-any -- what a worker has is not known here */
    const self = globalThis as any;
    const told: any[] = [];
    self.registration.showNotification = (title: string, more: object) => {
      told.push({ title, ...more, close() {} });
      return Promise.resolve();
    };
    self.dispatchEvent(new self.PushEvent('push', { data: JSON.stringify(given) }));
    const press = new self.Event('notificationclick');
    Object.assign(press, {
      notification: told[0],
      waitUntil: (p: Promise<void>) => p.catch(() => {}),
    });
    self.dispatchEvent(press);
    return { title: told[0].title as string, tag: told[0].tag as string };
    /* eslint-enable @typescript-eslint/no-explicit-any */
  }, notice);
  expect(shown).toEqual({ title: notice.title, tag: notice.subject });
  await phone.waitForURL(`**${notice.path}`);
});

test('2 and 7. in one’s account it is seen, taken away, and leaving stops it', async () => {
  const at = `${s.world.url}${c.at}/account`;
  await phone.goto(at);
  await phone.getByText('Cet appareil').waitFor();
  await shot(phone, 'account-on');
  for (const width of [DESK.width, 1024, PHONE.width]) {
    await phone.setViewportSize({ width, height: 850 });
    expect(
      await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(0);
  }
  await phone.getByRole('button', { name: 'Retirer' }).click();
  await phone.getByRole('button', { name: 'Me prévenir sur cet appareil' }).click();
  await phone.getByText('Cet appareil').waitFor();
  await phone.getByRole('button', { name: 'Se déconnecter' }).click();
  await phone.waitForURL('**/sign-in');
  expect(await phone.evaluate(() => localStorage.getItem('trial'))).toBeNull();
  const again = await s.world.call(ada.jar, 'GET', '/v1/me/devices');
  expect(again.status).toBe(401);
});

test('1. on an iPhone, it says how to install it; not now is kept', async () => {
  const bob = await s.world.person('bob', 'en');
  const page = await s.open('/legal/cookies', { as: bob, size: PHONE, lang: 'en' });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone) Safari/604.1' });
    delete (window as { PushManager?: unknown }).PushManager;
  });
  const { body } = await bob.post('/v1/companies', { name: 'Other' });
  await bob.post(`/v1/c/${body.id}/messages`, { from: 'z@example.org', subject: 'A', text: 'B' });
  await page.goto(`${s.world.url}/c/${body.id}/today`);
  await page.getByText(/Add to Home Screen/).waitFor();
  await shot(page, 'iphone');
  await page.getByRole('button', { name: 'Not now' }).click();
  await page.reload();
  await page.getByRole('heading', { level: 1 }).waitFor();
  expect(await page.getByText(/Add to Home Screen/).count()).toBe(0);
});
