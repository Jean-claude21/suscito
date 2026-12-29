import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { firm, fits, shot } from './firm.ts';
import { createStage, gesture, type Person, PHONE, type Stage } from './stage.ts';

const HEAD = 'Nom;Référence;Étape;Le jour;Prix (EUR);Payé;Suivi par;Client;Notes';
const CSV = `${HEAD}
Table chêne;T1;à faire;04/03/2026;1 234,50;oui;Ada;Dupont;x
"Banc; ""court""";T2;Fait;25/03/2026;12;non;;Durand;
Étagère;T3;Perdu;02/04/2026;99,9;oui;Zoé;;
`;

describe('a table in, a list out', () => {
  let s: Stage;
  let ada: Person;
  let bea: Person;
  let f: Awaited<ReturnType<typeof firm>>;
  let page: Page;
  const model = randomUUID();
  const clients = randomUUID();
  const box = (p: Page) => p.getByRole('dialog');
  const open = async (p: Page, what = 'Importer un tableau') => {
    await gesture(p, what);
    await box(p).waitFor();
  };
  const give = (p: Page, name: string, bytes: Buffer) =>
    p.locator('input[type=file][accept*=csv]').setInputFiles({ name, mimeType: '', buffer: bytes });
  const sums = async (p: Page) =>
    Object.fromEntries(
      await box(p)
        .locator('.count1 dl > div')
        .evaluateAll((all) =>
          all.map((e) => [e.querySelector('dt')!.textContent, e.querySelector('dd')!.textContent]),
        ),
    );
  const goes = (p: Page, column: string) =>
    box(p).getByRole('combobox', { name: `La colonne ${column} va dans` });
  const all = async () =>
    (await ada.post(`${f.api}/records/list`, { model, limit: 200 })).body.records as {
      title: string;
      values: Record<string, unknown>;
    }[];

  beforeAll(async () => {
    if (process.env.SHOTS) await mkdir(process.env.SHOTS, { recursive: true });
    s = await createStage();
    [ada, bea] = await Promise.all([s.world.person('Ada', 'fr'), s.world.person('Bea', 'fr')]);
    f = await firm(s, ada, ['projects']);
    await s.world.join(f.api, ada, bea, 'reader');
    const title = { kind: 'text', key: 'title', label: 'Nom' };
    const { status, body } = await ada.post(`${f.api}/changes`, {
      ops: [
        { kind: 'model.create', id: clients, name: 'Clients', fields: [title] },
        {
          kind: 'model.create',
          id: model,
          name: 'Commandes',
          fields: [
            title,
            { kind: 'text', key: 'ref', label: 'Référence', unique: true },
            {
              kind: 'choice',
              key: 'step',
              label: 'Étape',
              options: ['À faire', 'Fait'],
              step: true,
            },
            { kind: 'date', key: 'day', label: 'Jour' },
            { kind: 'money', key: 'price', label: 'Prix', currency: 'EUR' },
            { kind: 'checkbox', key: 'paid', label: 'Payé' },
            { kind: 'who', key: 'who', label: 'Suivi par' },
            { kind: 'link', key: 'client', label: 'Client', model: clients },
          ],
        },
        { kind: 'record.create', model: clients, values: { title: 'Dupont' } },
      ],
    });
    expect(status, JSON.stringify(body)).toBe(200);
    page = await s.open(`${f.at}/base/${model}`, { as: ada });
  });
  afterAll(async () => {
    // Taken back while its name is on the screen, a linked record is asked for once more.
    expect(s?.complaints.filter((line) => !line.includes('404'))).toEqual([]);
    await s?.stop();
  });

  it('1, 2. a workbook, two kinds of CSV and a paste say the same; each column finds its field', async () => {
    const workbook = await readFile(join(import.meta.dirname, 'table.xlsx'));
    const old = Buffer.from(CSV, 'latin1');
    const seen: unknown[] = [];
    for (const [name, bytes] of [
      ['table.xlsx', workbook],
      ['table.csv', Buffer.from(CSV)],
      ['ancien.csv', old],
      ['', Buffer.from(CSV.replaceAll(';', '\t').replace('"Banc\t ""court"""', 'Banc; "court"'))],
    ] as const) {
      await open(page);
      if (name) await give(page, name, bytes);
      else {
        await shot(page, 'choose');
        await box(page)
          .getByRole('button', { name: /Choisir un fichier/ })
          .evaluate((e, text) => {
            const clipboardData = new DataTransfer();
            clipboardData.setData('text/plain', text);
            e.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
          }, bytes.toString());
      }
      await box(page).locator('.count1').waitFor();
      seen.push([
        await sums(page),
        await box(page)
          .locator('.maps1 select')
          .evaluateAll((e) => e.map((x) => (x as HTMLSelectElement).value)),
        await box(page).locator('.as1').allTextContents(),
        await box(page)
          .locator('.wrongs1 li')
          .allTextContents()
          .then((all) => all.map((x) => x.replace(/\s/g, ' '))),
      ]);
      if (name === 'table.xlsx') {
        await shot(page, 'import');
        await fits(page);
      }
      await box(page).getByRole('button', { name: 'Annuler' }).click();
    }
    expect(seen[0]).toEqual([
      { Nouvelles: '3' },
      ['title', 'ref', 'step', 'day', 'price', 'paid', 'who', 'client', ''],
      expect.any(Array),
      [
        'Ligne 3 Client : aucune fiche ne s’appelle « Durand ».',
        'Ligne 4 Étape : « Perdu » n’est pas un des choix.',
        'Ligne 4 Suivi par : personne ici ne s’appelle « Zoé ».',
      ],
    ]);
    expect((seen[0] as string[][])[2]!.map((x) => x.replace(/\s/g, ' '))).toEqual([
      'Table chêne',
      'T1',
      'À faire',
      '4 mars 2026',
      '1 234,50 €',
      'Oui',
      // Their face, then their name.
      'AAda',
      'Dupont',
    ]);
    for (const other of seen.slice(1)) expect(other).toEqual(seen[0]);
    expect(await all()).toEqual([]);
  });

  it('3, 4, 7, 8. what was said is what is written, once; what is missing is made; one gesture takes it back', async () => {
    await open(page);
    await give(page, 'table.csv', Buffer.from(CSV));
    // A column set aside, then put back.
    await goes(page, 'Le jour').selectOption('');
    await expect.poll(() => box(page).locator('.maps1 li.off').count()).toBe(2);
    await goes(page, 'Le jour').selectOption('day');
    await box(page)
      .getByRole('checkbox', { name: /Créer aussi ce qui manque/ })
      .check();
    await expect.poll(() => box(page).locator('.wrongs1 li').count()).toBe(1);
    await shot(page, 'import-made');
    await box(page).getByRole('button', { name: 'Importer 3 fiches' }).click();
    const toast = page.locator('#toast');
    await toast.getByText('Import terminé : 3 ajoutées, 0 mise à jour.').waitFor();
    await expect.poll(async () => (await all()).length).toBe(3);
    expect((await all()).find((r) => r.title === 'Étagère')!.values.step).toBe('Perdu');
    await page.getByText('Table chêne').first().waitFor();
    await shot(page, 'imported');
    // The same file again: nothing to do.
    await open(page);
    await give(page, 'table.csv', Buffer.from(CSV));
    await expect.poll(() => sums(page)).toEqual({ Nouvelle: '0', Inchangées: '3' });
    expect(
      await box(page)
        .getByRole('button', { name: /^Importer 0/ })
        .isDisabled(),
    ).toBe(true);
    await box(page).getByRole('button', { name: 'Annuler' }).click();
    await expect
      .poll(async () => (await ada.get(`${f.api}/changes`)).body.changes[0])
      .toMatchObject({
        via: 'import',
        reason: 'table.csv',
      });
    expect((await ada.get(`${f.api}/cases`)).body.length ?? 0).toBeLessThan(3);
    await toast.getByRole('button', { name: 'Annuler' }).click();
    await expect.poll(async () => (await all()).length).toBe(0);
  });

  it('6. a day nobody can tell apart is asked', async () => {
    await open(page);
    await give(page, 'jours.csv', Buffer.from('Nom;Jour\nA;03/04/2026\n'));
    await box(page).getByText('3 avr. 2026').waitFor();
    await box(page)
      .getByRole('radio', { name: 'Mois d’abord' })
      .or(box(page).getByRole('button', { name: 'Mois d’abord' }))
      .first()
      .click();
    await box(page).getByText('4 mars 2026').waitFor();
    await shot(page, 'import-days');
    await box(page).getByRole('button', { name: 'Annuler' }).click();
    await open(page);
    await give(page, 'faux.xlsx', Buffer.from('PK nothing of the kind'));
    await box(page)
      .getByText(/Ce fichier ne se lit pas/)
      .waitFor();
    await give(page, 'vide.csv', Buffer.from('Nom;Jour\n'));
    await box(page)
      .getByText(/Aucune ligne dans ce tableau/)
      .waitFor();
    await page.keyboard.press('Escape');
  });

  it('9, 10. what goes out follows what is shown, on a file and on paper', async () => {
    await open(page);
    await give(page, 'table.csv', Buffer.from(CSV));
    await box(page).getByRole('checkbox').check();
    await box(page).getByRole('button', { name: 'Importer 3 fiches' }).click();
    await page.goto(`${s.world.url}${f.at}/base/${model}`);
    await page.locator('thead').getByRole('button', { name: 'Nom' }).click();
    await page.locator('.sift').getByRole('button', { name: /^Fait/ }).click();
    await expect.poll(() => page.locator('tbody tr').count()).toBe(1);
    await open(page, 'Exporter');
    await shot(page, 'export');
    await fits(page);
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      box(page).getByRole('button', { name: 'Télécharger' }).click(),
    ]);
    expect(file.suggestedFilename()).toBe('Commandes.csv');
    const text = await readFile(await file.path(), 'utf8');
    const [head, first, ...more] = text.slice(1).split('\r\n');
    expect(head).toMatch(/^Nom;/);
    expect(first).toMatch(/^"Banc; ""court""";/);
    expect(more).toEqual(['']);

    // On paper: the list alone, every page of it, with what was chosen.
    await page.evaluate(() => {
      window.print = () => void (document.title = 'printed');
    });
    await page.emulateMedia({ media: 'print' });
    const paper = page.locator('.paper1');
    const looked = page.evaluate(
      () =>
        new Promise<string>((ok) => {
          window.print = () => ok(document.querySelector<HTMLElement>('.paper1')!.innerText);
        }),
    );
    await page.emulateMedia({ media: 'screen' });
    await gesture(page, 'Imprimer la liste');
    await page.emulateMedia({ media: 'print' });
    await paper.locator('tbody tr').first().waitFor();
    await shot(page, 'paper');
    const said = await looked;
    expect(said).toContain('Commandes');
    expect(said).toContain('Étape est Fait');
    expect(said).toContain('1 fiche');
    expect(said).toContain('Banc; "court"');
    expect(said).not.toContain('Applications');
    await expect.poll(() => paper.count()).toBe(0);
    await page.emulateMedia({ media: 'screen' });
  });

  it('11. who only reads takes out, and brings nothing in', async () => {
    const hers = await s.open(`${f.at}/base/${model}`, { as: bea });
    await hers.getByRole('button', { name: /^Autres gestes sur/ }).click();
    await hers.getByRole('menuitem', { name: 'Exporter' }).waitFor();
    expect(await hers.getByRole('menuitem', { name: 'Importer un tableau' }).count()).toBe(0);
    await hers.context().close();
  });

  it('12. a thousand lines: weighed in less than three seconds, and one sees it go on', async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => `Ligne ${i};L${i};Fait;04/03/2026;${i},50`);
    await open(page);
    const began = Date.now();
    await give(page, 'mille.csv', Buffer.from(`Nom;Référence;Étape;Jour;Prix\n${rows.join('\n')}`));
    const go = box(page).getByRole('button', { name: 'Importer 1000 fiches' });
    await expect.poll(() => go.isEnabled()).toBe(true);
    expect(Date.now() - began).toBeLessThan(3000);
    await go.click();
    await box(page)
      .getByRole('status')
      .getByText(/sur 1000/)
      .waitFor();
    await shot(page, 'import-going');
    await page
      .locator('#toast')
      .getByText(/1000 ajoutées/)
      .waitFor({ timeout: 60_000 });
    await expect.poll(() => page.locator('.lst1-n').textContent()).toMatch(/^1.?001 fiches/);
  }, 90_000);

  it('13. phone, dark, English, keyboard', async () => {
    const phone = await s.open(`${f.at}/base/${model}`, {
      as: ada,
      size: PHONE,
      theme: 'dark',
      lang: 'en',
    });
    await phone.getByRole('button', { name: /^More about/ }).press('Enter');
    await phone.getByRole('menuitem', { name: 'Import a table' }).press('Enter');
    await shot(phone, 'choose-phone');
    await give(phone, 'table.csv', Buffer.from('Name,Price\nChair,"1,234.50"\nTable,abc\n'));
    await box(phone).locator('.count1').waitFor();
    await shot(phone, 'import-phone');
    await box(phone).locator('.count1').scrollIntoViewIfNeeded();
    await shot(phone, 'import-phone-end');
    const over = await phone.evaluate(() => {
      const d = document.querySelector('dialog')!;
      return [document.documentElement, d].map((e) => e.scrollWidth - e.clientWidth);
    });
    expect(Math.max(...over)).toBeLessThanOrEqual(0);
    await phone.context().close();
  });
});
