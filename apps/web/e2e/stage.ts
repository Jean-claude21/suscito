import { join } from 'node:path';
import { type Browser, chromium, type Locator, type Page } from 'playwright-core';
import { loadPages } from '../../server/src/platform/pages.ts';
import { afterEach } from 'vitest';
import { createWorld, PASSWORD, type World } from '../../server/test/world.ts';

export type Person = Awaited<ReturnType<World['person']>>;
export const DESK = { width: 1360, height: 850 };
export const PHONE = { width: 390, height: 844 };
export { PASSWORD };

/** The exact text of a field where one writes at length, its signs included, editor or plain box. */
export const written = (box: Locator) =>
  box.evaluate((e) => {
    if (e instanceof HTMLTextAreaElement) return e.value;
    // The editor draws only what is seen: its text is asked of it.
    const { cmTile, cmView } = e as unknown as Record<string, { view: { state: { doc: object } } }>;
    return String((cmTile ?? cmView)!.view.state.doc);
  });

/** What one does more rarely with a list stands behind one button. */
export async function gesture(page: Page, name: string) {
  await page.getByRole('button', { name: /^(Autres gestes sur|More about)/ }).click();
  await page.getByRole('menuitem', { name }).click();
}

/** What a failure is understood by: what the machines did, what the server said, what each page shows. */
let tale: (() => Promise<string>) | undefined;
afterEach(async ({ task }) => {
  if (task.result?.state === 'fail' && tale) console.log(await tale());
});

/** A real server, a real database, a real browser. The only stand-in is the program that thinks. */
export async function createStage(more?: Parameters<typeof createWorld>[2]) {
  const admin = process.env.KETE_TEST_DATABASE_URL;
  if (!admin) throw new Error('KETE_TEST_DATABASE_URL is missing');
  const pages = await loadPages(join(import.meta.dirname, '../dist'));
  if (!pages) throw new Error('Build the screens first: pnpm --filter @suscito/web build');
  const [world, browser]: [World, Browser] = await Promise.all([
    createWorld(admin, pages, more),
    // A microphone that beeps, on machines that have none.
    chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream'] }),
  ]);
  /** What a browser complained about: nothing is expected here. */
  const complaints: string[] = [];
  const opened: Page[] = [];

  tale = async () => {
    const pages = opened.filter((p) => !p.isClosed());
    const shown = await Promise.all(
      pages.map((p) =>
        p
          .evaluate(() => {
            const box = document.querySelector<HTMLElement>('.cm-content, textarea');
            const pressed = [...document.querySelectorAll('[aria-pressed=true]')]
              .map((b) => b.textContent)
              .join(', ');
            return `${location.pathname}\n${document.body.innerText}\nwritten: ${box?.innerText ?? ''}\npressed: ${pressed}`;
          })
          .catch(String),
      ),
    );
    return [...world.journal.slice(-60), ...world.errors, ...shown].join('\n---\n');
  };

  async function open(
    path: string,
    {
      as,
      size = DESK,
      lang = 'fr',
      theme = 'light',
      mic = false,
    }: {
      as?: Person;
      size?: { width: number; height: number };
      lang?: 'fr' | 'en';
      theme?: string;
      /** Whether this browser lets us hear. */
      mic?: boolean;
    } = {},
  ): Promise<Page> {
    const context = await browser.newContext({
      viewport: size,
      locale: lang,
      timezoneId: 'Europe/Paris',
      hasTouch: size.width < 500,
      reducedMotion: 'reduce',
      acceptDownloads: true,
      permissions: mic ? ['microphone'] : [],
    });
    const cookies = [
      ['suscito_lang', lang],
      ['suscito_theme', theme],
      ...(as ? [as.jar.split(/=(.*)/s)] : []),
    ];
    await context.addCookies(
      cookies.map(([name, value]) => ({ name: name!, value: value!, url: world.url })),
    );
    // Typing over laid out words, a browser tries a style of its own, that the page refuses. Any other
    // style refused is told.
    await context.addInitScript(() =>
      document.addEventListener('securitypolicyviolation', (e) => {
        if (!(e.target as Element).closest?.('.cm-content')) console.error('refused', e.sample);
      }),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    page.on('pageerror', (e) => complaints.push(`${page.url()} ${e.stack ?? e.message}`));
    page.on('console', (line) => {
      if (line.text().startsWith('Applying inline style')) return;
      if (['error', 'warning'].includes(line.type()))
        complaints.push(`${page.url()} ${line.text()} ${line.location().url}`);
    });
    opened.push(page);
    await page.goto(world.url + path);
    return page;
  }

  /** A company with the first loop installed, and a machine that answers. */
  async function company(owner: Person, name = 'Entreprise') {
    const { body } = await owner.post('/v1/companies', { name });
    const api = `/v1/c/${body.id}`;
    await owner.post(`${api}/starter`);
    return { id: body.id as string, api, at: `/c/${body.id}` };
  }

  return {
    world,
    open,
    blank: () => browser.newPage(),
    company,
    complaints,
    /** To understand a failure: what each page still open shows. */
    async see(dir: string, name: string) {
      for (const [i, page] of opened.entries())
        if (!page.isClosed()) await page.screenshot({ path: `${dir}/${name}-${i}.png` });
    },
    async stop() {
      // Some computers take long to let a browser go: nothing here waits for it.
      await Promise.race([browser.close(), new Promise((ok) => setTimeout(ok, 5000))]);
      await world.stop();
    },
  };
}
export type Stage = Awaited<ReturnType<typeof createStage>>;
