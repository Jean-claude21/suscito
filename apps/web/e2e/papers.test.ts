import { textOf } from '@kete/files';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { until } from '../../server/test/world.ts';
import { firm, fits, shot } from './firm.ts';
import { slow } from './slow.ts';
import { createStage, type Person, PHONE, type Stage } from './stage.ts';

const money = (key: string, label: string, calc?: object) => ({
  kind: 'money',
  key,
  label,
  currency: 'EUR',
  ...(calc && { calc }),
});
const euro = (amount: string) => ({ amount, currency: 'EUR' });

describe('documents made from records', () => {
  let s: Stage;
  let ada: Person;
  let bea: Person;
  let f: Awaited<ReturnType<typeof firm>>;
  let page: Page;
  let quote: string;
  let long: string;
  const [clients, quotes] = [randomUUID(), randomUUID()];
  const setup = () => `${f.at}/setup/${f.apps.projects}/documents?table=${quotes}`;
  const at = (id: string) => `${f.at}/base/${quotes}/${id}`;
  const words = (p: Page) =>
    p.locator('.sheets2').evaluate((e) => (e.textContent ?? '').replace(/[\s\u00a0\u202f]+/g, ' '));
  const box = (p: Page) => p.getByRole('dialog');
  const kept = async () => (await ada.get(`${f.api}/papers`)).body;

  beforeAll(async () => {
    if (process.env.SHOTS) await mkdir(process.env.SHOTS, { recursive: true });
    s = await createStage();
    [ada, bea] = await Promise.all([s.world.person('Ada', 'fr'), s.world.person('Bea', 'fr')]);
    f = await firm(s, ada, ['projects'], 'Atelier Morel');
    await s.world.join(f.api, ada, bea, 'reader');
    const title = { kind: 'text', key: 'title', label: 'Nom' };
    const line = (what: string, n: number, each: string) => ({ what, n, each: euro(each) });
    const lines = [line('Table en chêne, 220 × 95', 1, '1840'), line('Banc assorti', 2, '320.50')];
    const values: Record<string, string> = {
      client: clients,
      day: '2026-12-29',
      until: '2027-01-28',
    };
    const make = async (ops: object[]) => {
      const { status, body } = await ada.post(`${f.api}/changes`, { ops });
      expect(status, JSON.stringify(body)).toBe(200);
      return body.effects.map((e: { id: string }) => e.id) as string[];
    };
    await make([
      {
        kind: 'model.create',
        id: clients,
        name: 'Clients',
        fields: [
          title,
          { kind: 'text', key: 'email', label: 'E-mail', format: 'email' },
          { kind: 'text', key: 'address', label: 'Adresse', long: true },
        ],
      },
      {
        kind: 'model.create',
        id: quotes,
        name: 'Devis',
        fields: [
          title,
          { kind: 'serial', key: 'number', label: 'Numéro', prefix: 'D', yearly: true, digits: 4 },
          { kind: 'link', key: 'client', label: 'Client', model: clients },
          { kind: 'date', key: 'day', label: 'Date' },
          { kind: 'date', key: 'until', label: 'Valable jusqu’au' },
          {
            kind: 'lines',
            key: 'lines',
            label: 'Lignes',
            columns: [
              { kind: 'text', key: 'what', label: 'Désignation' },
              { kind: 'number', key: 'n', label: 'Quantité' },
              { kind: 'money', key: 'each', label: 'Prix', currency: 'EUR' },
              {
                kind: 'money',
                key: 'sum',
                label: 'Montant',
                currency: 'EUR',
                calc: { do: 'multiply', of: ['n', 'each'] },
              },
            ],
          },
          money('net', 'Total hors taxes', { sum: 'lines', of: 'sum' }),
          money('vat', 'TVA 20 %', { do: 'multiply', of: ['net', 0.2] }),
          money('due', 'Total à payer', { do: 'add', of: ['net', 'vat'] }),
          { kind: 'text', key: 'inside', label: 'Note interne', long: true },
        ],
      },
    ]);
    const [zoe] = await make([
      {
        kind: 'record.create',
        model: clients,
        values: {
          title: 'Zoé Lefèvre',
          email: 'zoe@example.org',
          address: '12 rue des Lilas\n44000 Nantes',
        },
      },
    ]);
    values.client = zoe!;
    [long] = (await make([
      {
        kind: 'record.create',
        model: quotes,
        values: {
          ...values,
          title: 'Mobilier de la salle',
          lines: Array.from({ length: 60 }, (_, i) => line(`Chaise numéro ${i + 1}`, 1, '10.10')),
        },
      },
    ])) as [string];
    [quote] = (await make([
      {
        kind: 'record.create',
        model: quotes,
        values: { ...values, title: 'Table de réunion', lines, inside: 'Marge à revoir' },
      },
    ])) as [string];
    const added = await ada.post(`${f.api}/apps/${f.apps.projects}/change`, {
      do: 'page.add',
      name: 'Devis',
      aim: 'list',
      model: quotes,
    });
    expect(added.status, JSON.stringify(added.body)).toBeLessThan(300);
  });
  afterAll(async () => {
    expect(s?.complaints).toEqual([]);
    await s?.stop();
  });

  it('9. a table without a model shows no way to a document', async () => {
    page = await s.open(at(quote), { as: ada });
    await page.getByRole('button', { name: 'Corriger' }).waitFor();
    expect(await page.getByRole('link', { name: 'Document', exact: true }).count()).toBe(0);
  });

  it('1. any table gets its document, and the real record follows each choice', async () => {
    await page.goto(s.world.url + setup());
    await shot(page, 'none');
    await page.getByRole('button', { name: 'Créer le modèle' }).click();
    await page.locator('.sheets2 svg').first().waitFor();
    expect(await words(page)).toContain('Table de réunion');
    expect(await words(page)).toContain('Marge à revoir');
    await page.getByRole('checkbox', { name: 'Note interne' }).uncheck();
    await expect.poll(() => words(page)).not.toContain('Marge à revoir');
    // Seen as one writes, kept when one leaves it.
    await page.getByLabel('Texte de fin').fill('Acompte de 30 % à la commande.');
    await expect.poll(() => words(page)).toContain('Acompte de 30 %');
    await page.getByLabel('Place pour signer').fill('Bon pour accord');
    await page.getByLabel('Place pour signer').blur();
    await expect.poll(async () => (await kept()).papers[quotes].sign).toBe('Bon pour accord');
    expect((await kept()).papers[quotes]).toMatchObject({
      end: 'Acompte de 30 % à la commande.',
      to: 'client',
    });
    expect((await kept()).papers[quotes].fields).not.toContain('inside');
    // Emptied, it finds the name it had.
    await page.getByLabel('Nom du document').fill('');
    await page.getByLabel('Nom du document').blur();
    await expect.poll(() => page.getByLabel('Nom du document').inputValue()).toBe('Devis');
    await page.getByRole('button', { name: /^Descendre Date/ }).click();
    await expect
      .poll(async () => (await kept()).papers[quotes].fields.slice(0, 2))
      .toEqual(['until', 'day']);
    await fits(page);
  });

  it('5. logo, name, colour, foot and language', async () => {
    await page
      .locator('input[type=file]')
      .setInputFiles(join(import.meta.dirname, '../public/icon.svg'));
    await page.locator('.sheets2 image').waitFor({ state: 'attached' });
    await page.getByLabel('Nom de l’entreprise').fill('Atelier Morel, ébénistes');
    await page.getByLabel('Bas de page', { exact: false }).last().fill('SIRET 123 456 789 00012');
    await page.getByLabel('Couleur').fill('#8a3b12');
    await page.getByLabel('Couleur').blur();
    await expect
      .poll(async () => (await kept()).head)
      .toMatchObject({ name: 'Atelier Morel, ébénistes', color: '#8a3b12', lang: 'fr' });
    await expect.poll(() => words(page)).toContain('SIRET 123 456 789 00012');
    // The first to leave is the last to arrive: what was written last is what stays.
    const late = await slow(page, '**/papers/head');
    await page.getByLabel('Nom de l’entreprise').fill('Atelier Morel');
    await page.getByLabel('Nom de l’entreprise').blur();
    await page.getByLabel('Couleur').fill('#2f5d50');
    await page.getByLabel('Couleur').blur();
    await expect.poll(late).toBe(2);
    expect((await kept()).head).toMatchObject({ name: 'Atelier Morel', color: '#2f5d50' });
    await page
      .getByRole('group', { name: 'Langue des documents' })
      .getByRole('button', { name: 'English' })
      .click();
    await expect.poll(() => words(page)).toContain('December 29, 2026');
    await page
      .getByRole('group', { name: 'Langue des documents' })
      .getByRole('button', { name: 'Français' })
      .click();
    await expect.poll(() => words(page)).toContain('29 décembre 2026');
    await shot(page, 'settings');
  });

  it('2, 3, 4. the document of a record, on the screen and in the PDF', async () => {
    await page.goto(s.world.url + at(quote));
    await page.getByRole('link', { name: 'Document', exact: true }).click();
    await page.locator('.sheets2 svg').first().waitFor();
    const said = await words(page);
    for (const x of ['Zoé Lefèvre', '44000 Nantes', '2 481,00 €', '496,20 €', '2 977,20 €'])
      expect(said).toContain(x);
    await page.waitForTimeout(300);
    await shot(page, 'document');
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Télécharger' }).click(),
    ]);
    expect(file.suggestedFilename()).toMatch(/^Devis D-\d{4}-\d{4}\.pdf$/);
    if (process.env.SHOTS) await file.saveAs(join(process.env.SHOTS, 'quote.pdf'));
    const read = await textOf('application/pdf', await readFile(await file.path()));
    expect(read!.replace(/[\s\u00a0\u202f]+/g, ' ')).toContain('2 977,20 €');
    await fits(page);
    await page.goto(`${s.world.url}${at(long)}/paper`);
    await expect.poll(() => page.locator('.sheets2 svg').count()).toBeGreaterThan(1);
    const pages = await page.locator('.sheets2 svg').allTextContents();
    for (const [i, text] of pages.entries()) expect(text).toContain(`${i + 1} / ${pages.length}`);
    expect((await words(page)).match(/Chaise numéro/g)).toHaveLength(60);
    await page.locator('.sheets2 svg').nth(1).scrollIntoViewIfNeeded();
    await shot(page, 'long');
  });

  it('6. it leaves once, with its PDF, and what left is found on it', async () => {
    await page.goto(`${s.world.url}${at(quote)}/paper`);
    await page.getByRole('button', { name: 'Envoyer' }).click();
    expect(await box(page).getByLabel('À', { exact: true }).inputValue()).toBe('zoe@example.org');
    expect(await box(page).getByLabel('Objet').inputValue()).toMatch(
      /^Devis D-\d{4}-\d{4}, Table de réunion$/,
    );
    await shot(page, 'send');
    await fits(page);
    const before = s.world.sent.length;
    await box(page).getByRole('button', { name: 'Envoyer' }).dblclick();
    await page.getByText('Envoyé à zoe@example.org.').waitFor();
    const left = s.world.sent.slice(before);
    expect(left).toHaveLength(1);
    expect(left[0]!.files![0]!.name).toMatch(/^Devis D-\d{4}-\d{4}\.pdf$/);
    const list = page.getByRole('complementary', { name: 'Envois' });
    await list.getByText('zoe@example.org').waitFor();
    const link = list.getByRole('link', { name: 'Ouvrir ce qui est parti' });
    const answer = await fetch(s.world.url + (await link.getAttribute('href'))!, {
      headers: { cookie: ada.jar },
    });
    expect(answer.headers.get('content-type')).toBe('application/pdf');
    await shot(page, 'sent');
  });

  it('7. an agent prepares it; one opens the PDF before one says yes', async () => {
    const nora = (await ada.get(`${f.api}/work`)).body.agents[0].id as string;
    const say = (path: string, tool: string, input: object, more = {}) =>
      ada.post(`${f.api}${path}`, { text: `USE ${tool} ${JSON.stringify(input)}`, ...more });
    const talk = await say(
      '/talks',
      'make_document',
      { record: quote },
      {
        with: [{ kind: 'agent', id: nora }],
      },
    );
    const file = await until(async () => {
      const { body } = await ada.get(`${f.api}/cases/${talk.body.id}`);
      return body.messages?.length === 2 && body.files?.[0];
    });
    await say(`/cases/${talk.body.id}/say`, 'act_send_message', {
      to: 'zoe@example.org',
      subject: 'Votre devis',
      text: 'Bonjour Zoé, voici votre devis.',
      files: [file.id],
    });
    await page.goto(`${s.world.url}${f.at}/talks/${talk.body.id}`);
    const open = page.getByRole('button', { name: `Ouvrir ${file.name}` });
    await page.getByText('Bonjour Zoé, voici votre devis.', { exact: true }).waitFor();
    // Once under the answer of the agent, once in what waits for a yes.
    await expect.poll(() => open.count()).toBeGreaterThan(1);
    await shot(page, 'agent');
    await page.getByRole('button', { name: 'Envoyer', exact: true }).first().click();
    await expect.poll(() => s.world.sent.at(-1)?.subject).toContain('Votre devis');
    expect(s.world.sent.at(-1)!.files![0]!.name).toBe(file.name);
  });

  it('8, 10. who reads downloads and does not send; phone, dark, English, keyboard', async () => {
    const hers = await s.open(`${at(quote)}/paper`, {
      as: bea,
      size: PHONE,
      theme: 'dark',
      lang: 'en',
    });
    await hers.locator('.sheets2 svg').first().waitFor();
    await hers.getByRole('link', { name: 'Download' }).waitFor();
    expect(await hers.getByRole('button', { name: 'Send' }).count()).toBe(0);
    expect(await hers.getByRole('link', { name: 'Change the template' }).count()).toBe(0);
    await shot(hers, 'phone-dark');
    await hers.context().close();
    const phone = await s.open(setup(), { as: ada, size: PHONE });
    await phone.locator('.sheets2 svg').first().waitFor();
    await shot(phone, 'settings-phone');
    await phone.getByRole('checkbox', { name: 'Note interne' }).focus();
    await phone.keyboard.press('Space');
    await expect.poll(async () => (await kept()).papers[quotes].fields).toContain('inside');
    await shot(phone, 'settings-phone-2');
    await phone.context().close();
    await page.goto(s.world.url + setup());
    await page.getByRole('button', { name: 'Ne plus en faire de document' }).click();
    await page.getByRole('button', { name: 'Créer le modèle' }).waitFor();
    await page.locator('#toast').getByRole('button', { name: 'Annuler' }).click();
    await page.locator('.sheets2 svg').first().waitFor();
  });
});
