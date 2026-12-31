import { mkdir } from 'node:fs/promises';
import { inSystem } from '@kete/core';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createStage, PHONE, type Stage } from './stage.ts';

let s: Stage;
const shots = process.env.SHOTS;
beforeAll(async () => {
  s = await createStage();
  if (shots) await mkdir(shots, { recursive: true });
});
afterAll(async () => {
  await s?.stop();
  expect(s?.complaints).toEqual([]);
});

/** A small real picture, drawn by the browser itself. */
const picture = (page: Awaited<ReturnType<Stage['open']>>) =>
  page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 640, height: 420 });
    const x = c.getContext('2d')!;
    x.fillStyle = '#c9a26b';
    x.fillRect(0, 0, 640, 420);
    x.fillStyle = '#7a4d23';
    x.fillRect(90, 150, 460, 40);
    x.fillRect(120, 190, 26, 170);
    x.fillRect(494, 190, 26, 170);
    return c.toDataURL('image/png').split(',')[1]!;
  });

test('a message with a picture and a table: read, answered with a document one opens', async () => {
  const ada = await s.world.person('ada', 'fr');
  const c = await s.company(ada);
  const page = await s.open(`${c.at}/talks/new`, { as: ada });
  await page.getByRole('main').getByRole('button', { name: 'Nora' }).click();
  const data = await picture(page);
  await page.locator('input[type=file]').setInputFiles([
    { name: 'table.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') },
    { name: 'prix.csv', mimeType: 'text/csv', buffer: Buffer.from('article;prix\nchêne;480') },
  ]);
  await page.getByText('table.png').waitFor();
  const send = page.getByRole('button', { name: 'Envoyer' });
  await expect.poll(() => send.isEnabled()).toBe(true);
  await page.getByRole('textbox').fill('Que dit ce tableau ?');
  if (shots) await page.screenshot({ path: `${shots}/talk-writing.png` });
  await send.click();
  const log = page.getByRole('log');
  await log.getByAltText('table.png').waitFor();
  await s.world.machine(ada, {});
  await log.getByText('Here is what I read').waitFor();
  // What it wrote with marks is drawn, not shown as marks.
  expect(await log.locator('.md li strong').first().textContent()).toBe('table.png');
  if (shots) await page.screenshot({ path: `${shots}/talk.png` });

  await log.getByRole('button', { name: 'Ouvrir Summary.md' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('heading', { name: 'Summary', exact: true }).waitFor();
  if (shots) await page.screenshot({ path: `${shots}/talk-file.png` });
  const [taken] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('link', { name: 'Télécharger' }).click(),
  ]);
  expect(taken.suggestedFilename()).toBe('Summary.md');
  await page.keyboard.press('Escape');
  await log.getByRole('button', { name: 'Ouvrir table.png' }).click();
  await expect
    .poll(() => dialog.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth))
    .toBe(640);
  await page.keyboard.press('Escape');
  if (shots) {
    const phone = await s.open(new URL(page.url()).pathname, {
      as: ada,
      size: PHONE,
      theme: 'dark',
    });
    await phone.getByText('Here is what I read').waitFor();
    await phone.screenshot({ path: `${shots}/talk-phone.png` });
  }
});

test('a file too large is said before it leaves; pasting and dropping join too', async () => {
  const eve = await s.world.person('eve', 'en');
  const c = await s.company(eve);
  const page = await s.open(`${c.at}/talks/new`, { as: eve, lang: 'en' });
  await page.getByRole('main').getByRole('button', { name: 'Nora' }).click();
  const drop = (kind: 'paste' | 'drop', name: string, bytes: number) =>
    page.evaluate(
      ([kind, name, bytes]) => {
        const held = new DataTransfer();
        held.items.add(new File([new Uint8Array(bytes as number).fill(65)], name as string));
        const at = document.querySelector(
          kind === 'paste' ? '.box .cm-content, .box textarea' : '.cv',
        )!;
        at.dispatchEvent(
          kind === 'paste'
            ? new ClipboardEvent('paste', { clipboardData: held, bubbles: true, cancelable: true })
            : new DragEvent('drop', { dataTransfer: held, bubbles: true, cancelable: true }),
        );
      },
      [kind, name, bytes] as const,
    );
  await drop('drop', 'huge.bin', 20 * 2 ** 20 + 1);
  await page.getByText(/^Too large: 21 MB|^Too large/).waitFor();
  const send = page.getByRole('button', { name: 'Send' });
  expect(await send.isDisabled()).toBe(true);
  await page.getByRole('button', { name: 'Remove huge.bin' }).click();
  await drop('paste', 'note.txt', 12);
  await drop('drop', 'plan.txt', 12);
  await expect.poll(() => send.isEnabled()).toBe(true);
  // A message may be made of files alone.
  await send.click();
  await page.getByRole('log').getByRole('button', { name: 'Open plan.txt' }).waitFor();
  await page.getByRole('log').getByRole('button', { name: 'Open note.txt' }).waitFor();
});

test('nothing written by an agent can run or lead astray', async () => {
  const bob = await s.world.person('bob', 'fr');
  const c = await s.company(bob);
  const { body: work } = await bob.get(`${c.api}/work`);
  const agent = work.agents[0].id;
  const talk = await bob.post(`${c.api}/talks`, {
    with: [{ kind: 'agent', id: agent }],
    text: 'x',
  });
  await inSystem(s.world.db, (tx) =>
    tx.query(`insert into messages (space_id, case_id, actor, text) values ($1, $2, $3, $4)`, [
      c.id,
      talk.body.id,
      JSON.stringify({ kind: 'agent', id: agent }),
      '## Bilan\n\n<img src=x onerror="document.title=1">\n\n[clic](javascript:alert(1)) et [site](https://example.org)\n\n| Poste | Total |\n|---|---|\n| Bois | 480 € |\n\n```\nnpm test\n```\n\n- [x] fait',
    ]),
  );
  const page = await s.open(`${c.at}/talks/${talk.body.id}`, { as: bob });
  await page.getByRole('heading', { name: 'Bilan' }).waitFor();
  const log = page.getByRole('log');
  expect(await log.locator('img').count()).toBe(0);
  // Of what the agent wrote, one link alone; the other one is ours, and links a computer.
  expect(await log.getByRole('link').allInnerTexts()).toEqual(['site', 'Relier mon ordinateur']);
  expect(await log.getByText('<img src=x').count()).toBe(1);
  if (shots) await page.screenshot({ path: `${shots}/talk-marks.png` });
});
