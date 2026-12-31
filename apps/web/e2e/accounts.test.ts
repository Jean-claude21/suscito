import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStage, PASSWORD, type Stage } from './stage.ts';

let s: Stage;
beforeAll(async () => void (s = await createStage()));
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'accounts');
  await s.stop();
});

describe('entering', () => {
  it('1. creates an account: password twice, seen or hidden, terms accepted with their links', async () => {
    const page = await s.open('/');
    await page.getByLabel('Votre adresse e-mail').first().fill('lina@example.org');
    await page.getByRole('button', { name: 'Créer un compte' }).first().click();
    await page.getByLabel('Votre nom').fill('Lina Morel');
    await page.getByLabel('E-mail').fill('lina@example.org');
    const first = page.locator('input[name=password]');
    await first.fill(PASSWORD);
    expect(await first.getAttribute('type')).toBe('password');
    await page
      .getByRole('button', { name: /^Afficher/ })
      .first()
      .click();
    expect(await first.getAttribute('type')).toBe('text');
    await page.getByRole('button', { name: /^Masquer/ }).click();
    expect(await first.getAttribute('type')).toBe('password');

    const terms = page.getByRole('checkbox');
    const links = page.locator('label:has(input[type=checkbox]) a');
    expect(await links.evaluateAll((all) => all.map((a) => a.getAttribute('href')))).toEqual([
      '/legal/terms',
      '/legal/privacy',
    ]);
    const create = page.getByRole('button', { name: 'Créer un compte' });
    await page.locator('input[name=confirm]').fill('another password');
    await create.click();
    // Not accepted: the browser itself holds the form back.
    expect(await terms.evaluate((e: HTMLInputElement) => e.validity.valueMissing)).toBe(true);
    expect(page.url()).toContain('/sign-up');
    await terms.check();
    await create.click();
    await page.getByText('Les deux mots de passe ne sont pas les mêmes.').waitFor();
    await page.locator('input[name=confirm]').fill(PASSWORD);
    await create.click();
    await page.getByRole('heading', { name: 'Bienvenue Lina' }).waitFor();

    await page.getByLabel('Son nom').fill('Atelier');
    await page.getByRole('button', { name: 'Créer' }).click();
    await page.getByRole('heading', { name: 'Votre entreprise est vide' }).waitFor();
    // 13. the logo leads to the application for someone signed in
    await page.goto(`${s.world.url}/legal/terms`);
    await page.getByRole('link', { name: 'Accueil' }).click();
    await page.waitForURL('**/today');
    // Refused twice, on purpose: the only complaint is the answer 400 of the server.
    expect(s.complaints.splice(0).filter((c) => !c.includes('400'))).toEqual([]);
  });

  it('2. forgets a password, chooses another, and comes in', async () => {
    const p = await s.world.person('forgetful');
    const page = await s.open('/sign-in');
    await page.getByRole('link', { name: 'Mot de passe oublié' }).click();
    await page.getByLabel('E-mail').fill(p.email);
    await page.getByRole('button', { name: 'Envoyer le lien' }).click();
    await page.getByText('un lien vient de partir').waitFor();
    await expect.poll(() => s.world.sent.some((m) => m.to === p.email)).toBe(true);
    const mail = s.world.sent.find((m) => m.to === p.email)!;
    await page.goto(/https?:\S+\/reset\S+/.exec(mail.text)![0]);
    await page.locator('input[name=password]').fill('a brand new one');
    await page.locator('input[name=confirm]').fill('a brand new one');
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await page.getByText('Votre mot de passe est changé').waitFor();
    await page.getByRole('main').getByRole('link', { name: 'Se connecter' }).click();
    await page.getByLabel('E-mail').fill(p.email);
    await page.locator('input[name=password]').fill('a brand new one');
    await page.getByRole('main').getByRole('button', { name: 'Se connecter' }).click();
    // The account was made in English: its language is the one that counts from here.
    await page.getByRole('heading', { name: 'Welcome forgetful' }).waitFor();
  });

  it('comes back to the page that was asked, never elsewhere', async () => {
    const p = await s.world.person('direct', 'fr');
    const { at } = await s.company(p);
    for (const [next, there] of [
      [`${at}/connections`, `${at}/connections`],
      ['https://elsewhere.example', '/start'],
      ['//elsewhere.example', '/start'],
    ] as const) {
      const page = await s.open(`/sign-in?next=${encodeURIComponent(next)}`);
      await page.getByLabel('E-mail').fill(p.email);
      await page.locator('input[name=password]').fill(PASSWORD);
      await page.getByRole('main').getByRole('button', { name: 'Se connecter' }).click();
      await page.waitForURL(s.world.url + there);
      await page.context().close();
    }
  });

  it('12. speaks French and English from every public page, and remembers it; dark or light too', async () => {
    const page = await s.open('/');
    const lang = () => page.evaluate(() => document.documentElement.lang);
    for (const path of ['/', '/sign-in', '/sign-up', '/forgot', '/legal/notice']) {
      await page.goto(s.world.url + path);
      await page.getByRole('button', { name: 'English' }).click();
      await page.getByRole('contentinfo').getByText('Terms of use').waitFor();
      await page.reload();
      expect(await lang()).toBe('en');
      await page.getByRole('button', { name: 'Français' }).click();
      expect(await lang()).toBe('fr');
    }
    await page.getByRole('button', { name: 'Passer en sombre' }).click();
    await page.goto(`${s.world.url}/sign-up`);
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  });

  it('13. has real legal pages, at the foot of every public page, and the logo leads home', async () => {
    const pages = ['notice', 'terms', 'privacy', 'cookies', 'processing'].map((p) => `/legal/${p}`);
    const page = await s.open('/');
    for (const path of ['/', '/sign-in', '/sign-up', '/forgot', '/reset', '/join', ...pages]) {
      await page.goto(s.world.url + path);
      const foot = page.getByRole('contentinfo').getByRole('link');
      await foot.first().waitFor();
      const links = await foot.evaluateAll((all) => all.map((a) => a.getAttribute('href')));
      expect(links.slice(0, 5)).toEqual(pages);
    }
    for (const lang of ['fr', 'en'] as const)
      for (const path of pages) {
        const read = await s.open(path, { lang });
        const text = await read.getByRole('article').innerText();
        expect(text.length).toBeGreaterThan(300);
        expect(text).toMatch(/2026/);
        await read.context().close();
      }
    await page.getByRole('link', { name: 'Accueil' }).click();
    await page.waitForURL(`${s.world.url}/`);
    expect(s.complaints.splice(0)).toEqual([]);
  });
});
