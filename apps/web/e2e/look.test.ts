import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { until } from '../../server/test/world.ts';
import { content } from './content.ts';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let anne: Person;
const inside: string[] = [];
const outside = ['/', '/sign-in', '/sign-up', '/forgot', '/reset', '/legal/privacy', '/nowhere'];
beforeAll(async () => {
  s = await createStage();
  anne = await s.world.person('anne', 'fr');
  const { at, api } = await s.company(anne, 'Une entreprise au nom plutôt long');
  await s.world.machine(anne);
  await anne.post(`${api}/messages`, {
    from: 'Someone With A Long Name <a.very.long.address.that.never.ends@example.com>',
    subject: 'Une demande dont l’objet est long, vraiment long, plus long que ce qui tient ici',
    text: `Bonjour, https://example.com/${'a'.repeat(120)}`,
  });
  await until(async () => (await anne.get(`${api}/requests`)).body.length);
  const get = async (path: string) => (await anne.get(api + path)).body;
  const [work, models, cases, asks] = await Promise.all([
    get('/work'),
    get('/models'),
    get('/cases?kind=case'),
    get('/requests'),
  ]);
  const team = (
    await anne.post(`${api}/teams`, {
      definition: {
        name: 'Une équipe au nom vraiment très long, plus long que la barre',
        purpose: `Dire ce qui est vrai. https://example.com/${'b'.repeat(120)}`,
        members: [...work.agents.map((a: { id: string }) => ({ kind: 'agent', id: a.id }))],
      },
    })
  ).body;
  await anne.post(`${api}/skills`, {
    name: 'Une compétence au nom plutôt long, lui aussi',
    text: '# Ton\n\nSobre.',
    to: `team:${team.id}`,
  });
  const talk = (
    await anne.post(`${api}/talks`, {
      with: [{ kind: 'agent', id: work.agents[0].id }],
      text: 'Bonjour',
    })
  ).body;
  const [record] = await get(`/search?q=example`);
  const [app] = (await get('/menu')).apps;
  const c = await content(s, anne, api, anne.id, work.agents[0].id);
  inside.push(
    ...[
      'today',
      'talks/new',
      `talks/${talk.id ?? talk.case}`,
      'cases',
      `cases/${cases[0].id}`,
      `requests/${asks[0].id}`,
      'diagram',
      'diagram/new',
      `diagram/${work.attributions[0].id}`,
      `agents/${work.agents[0].id}`,
      `agents/${work.agents[0].id}?beside=about`,
      'agents/new',
      'files',
      'teams',
      `teams/${team.id}`,
      `base/${models[0].id}`,
      'base/diagram',
      `base/${models[0].id}/${record.id}`,
      'connections',
      'administration',
      'account',
      'apps',
      'apps/new',
      `apps/${app.id}`,
      ...app.pages.map((p: { id: string }) => `apps/${app.id}/${p.id}`),
      ...['pages', 'page', 'tables', 'access', 'about'].map((what) => `setup/${app.id}/${what}`),
      'administration?show=tables',
      `boards/${c.board}`,
      ...Object.values(c.views).map((v) => `base/${c.posts}?view=${v}`),
      `base/${c.posts}?view=${c.views['Par canal']}&part=Blog`,
    ].map((p) => `${at}/${p}`),
    '/start',
  );
}, 60_000);
afterAll(async () => {
  if (process.env.SHOTS) await s.see(process.env.SHOTS, 'look');
  await s.stop();
});

/** What sticks out, what is too pale, what has no name. */
const faults = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const name = (e: Element) =>
      `${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''} « ${(e.textContent ?? '').trim().slice(0, 40)} »`;
    const draw = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const rgba = (color: string) => {
      draw.clearRect(0, 0, 1, 1);
      draw.fillStyle = color;
      draw.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = draw.getImageData(0, 0, 1, 1).data;
      return [r!, g!, b!, a! / 255] as const;
    };
    const over = (top: readonly number[], under: readonly number[]) =>
      [0, 1, 2].map((i) => top[i]! * top[3]! + under[i]! * (1 - top[3]!)).concat(1);
    const light = (c: readonly number[]) => {
      const [r, g, b] = c.slice(0, 3).map((v) => {
        const x = v / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const behind = (e: Element): number[] => {
      const layers = [];
      for (let at: Element | null = e; at; at = at.parentElement)
        layers.push(rgba(getComputedStyle(at).backgroundColor));
      return layers.reduceRight<number[]>((under, top) => over(top, under), [255, 255, 255, 1]);
    };
    for (const e of document.querySelectorAll<HTMLElement>('#root *')) {
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const box = e.getBoundingClientRect();
      if (e.closest('.sr, .skip, svg') || !box.width) continue;
      if (
        box.right > innerWidth + 1 &&
        !e.closest('.tw, .sv, .tabs, .sift, .vw-cols, .vw-tl, .ld-rail, pre')
      )
        found.push(`out ${name(e)}`);
      if (e.matches('button, a, input, select, textarea') && !e.closest('label')) {
        const said =
          e.getAttribute('aria-label') ||
          (e as HTMLInputElement).labels?.[0]?.textContent ||
          e.textContent?.trim();
        if (!said) found.push(`nameless ${name(e)}`);
      }
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      if (!own || e.closest(':disabled, .off')) continue;
      const style = getComputedStyle(e);
      const back = behind(e);
      const ink = over(rgba(style.color), back);
      const [a, b] = [light(ink), light(back)].sort((x, y) => y - x) as [number, number];
      const ratio = (a + 0.05) / (b + 0.05);
      const large = parseFloat(style.fontSize) >= 24;
      if (ratio < (large ? 3 : 4.5)) found.push(`pale ${ratio.toFixed(2)} ${name(e)}`);
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) found.push('the page scrolls aside');
    return [...new Set(found)];
  });

describe('14. what it looks like', () => {
  const tablet = { width: 1024, height: 768 };
  it.each([
    ['computer, light, French', DESK, 'light', 'fr'],
    ['computer, dark, English', DESK, 'dark', 'en'],
    ['tablet, light, English', tablet, 'light', 'en'],
    ['phone, light, French', PHONE, 'light', 'fr'],
    ['phone, dark, English', PHONE, 'dark', 'en'],
  ] as const)(
    '%s',
    async (_, size, theme, lang) => {
      const wrong: Record<string, string[]> = {};
      for (const as of [undefined, anne]) {
        const page = await s.open('/', { size, theme, lang, ...(as && { as }) });
        for (const path of as ? inside : outside) {
          await page.goto(s.world.url + path);
          await page.getByRole('heading').first().waitFor();
          await page.waitForTimeout(150);
          const all = await faults(page);
          if (all.length) wrong[path] = all;
        }
        await page.context().close();
      }
      expect(wrong).toEqual({});
      expect(s.complaints.splice(0)).toEqual([]);
    },
    120_000,
  );
});

describe('15. by the keyboard', () => {
  it('searches and goes, Escape closes, focus comes back', async () => {
    const page = await s.open(inside[0]!, { as: anne });
    await page.getByRole('button', { name: 'Chercher ou aller à…' }).waitFor();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Aller au contenu');
    await page.keyboard.press('Control+k');
    await page.getByRole('dialog').getByRole('combobox').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    const search = page.getByRole('button', { name: 'Chercher ou aller à…' });
    await search.press('Enter');
    await page.getByRole('dialog').getByRole('combobox').waitFor();
    await page.keyboard.press('Escape');
    await expect.poll(() => search.evaluate((e) => e === document.activeElement)).toBe(true);
    await page.keyboard.press('Control+k');
    await page.keyboard.type('organigramme');
    await page.keyboard.press('Enter');
    await page.waitForURL('**/diagram');
  });

  it('decides without a mouse', async () => {
    const page = await s.open(inside[5]!, { as: anne });
    const send = page.getByRole('button', { name: 'Envoyer', exact: true });
    await send.waitFor();
    for (let i = 0; i < 60; i++) {
      if (await send.evaluate((e) => e === document.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    const ring = await send.evaluate((e) => getComputedStyle(e).outlineStyle);
    expect(ring).toBe('solid');
    const before = s.world.sent.length;
    await page.keyboard.press('Enter');
    await expect.poll(() => s.world.sent.length).toBe(before + 1);
  });
});
