/* eslint-disable @typescript-eslint/no-explicit-any -- what the server answers is read as it comes */
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, DESK, type Person, PHONE, type Stage } from './stage.ts';

let s: Stage;
let ada: Person;
let c: Awaited<ReturnType<Stage['company']>>;
beforeAll(async () => {
  s = await createStage();
  ada = await s.world.person('ada', 'fr');
  c = await s.company(ada);
}, 90_000);
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

/** On a slow computer, a moment passes between what a page decides and what it shows. */
test.for([
  { on: 'desk', size: DESK },
  { on: 'phone', size: PHONE },
])(
  'whoever enters the box as the editor comes keeps their place: $on',
  { timeout: 60_000 },
  async ({ size }) => {
    const { agents } = (await ada.get(`${c.api}/work`)).body;
    const nora = agents.find((a: any) => a.definition.name === 'Nora').id;
    const page = await s.open(`${c.at}/today`, { as: ada, size });
    await page.addInitScript(() => {
      const post = MessagePort.prototype.postMessage;
      MessagePort.prototype.postMessage = function (this: MessagePort, ...given: [any]) {
        setTimeout(() => post.apply(this, given), 15);
      };
    });
    // The box is there before the editor.
    await page.route(/\/assets\/editor-.*\.js/, async (route) => {
      await new Promise((ok) => setTimeout(ok, 700));
      await route.continue();
    });
    const ends: string[] = [];
    for (let i = 0; i < 8; i++) {
      await page.goto(`${s.world.url}${c.at}/agents/${nora}`);
      const box = page.getByRole('textbox', { name: 'Écrire à Nora' });
      await box.waitFor();
      ends.push(
        await box.evaluate(async (first: HTMLElement) => {
          const wait = () => new Promise((ok) => setTimeout(ok, 6));
          for (const end = performance.now() + 3000; performance.now() < end;) {
            first.focus();
            await wait();
            if (!first.isConnected)
              return document.activeElement?.closest('.wri') ? 'kept' : 'lost';
            first.blur();
            await wait();
            if (!first.isConnected) return 'was out';
          }
          return 'never came';
        }),
      );
    }
    expect(ends).not.toContain('lost');
    expect(ends).not.toContain('never came');
  },
);
