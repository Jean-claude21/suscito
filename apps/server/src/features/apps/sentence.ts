// A sentence becomes the file of an application, to be read again before anything is made.
import { type Field, type FieldInput, ModelFields } from '@kete/base';
import type { Question } from '@kete/work';
import { type Aim, AIMS, missingFor } from '@kete/views';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { build } from './build.ts';
import { type AppFile, readApp } from './shape.ts';
import type { Locale } from './words.ts';

const KINDS = [
  'text',
  'long',
  'number',
  'money',
  'date',
  'steps',
  'choice',
  'who',
  'yes_no',
  'link',
  'picture',
  'file',
  'email',
  'phone',
] as const;
const ICONS = [
  'box',
  'chart',
  'columns',
  'table',
  'calendar',
  'users',
  'file',
  'mail',
  'image',
  'flag',
  'check',
];
const short = z
  .string()
  .trim()
  .min(1)
  .transform((s) => s.slice(0, 60));
const Proposed = z.object({
  language: z.string().default(''),
  name: short,
  about: z
    .string()
    .trim()
    .default('')
    .transform((s) => s.slice(0, 200)),
  icon: z.string().default('box'),
  tables: z
    .array(
      z.object({
        name: short,
        fields: z
          .array(
            z.object({
              name: short,
              kind: z.enum(KINDS).catch('text'),
              options: z.array(z.string()).default([]),
              to: z.string().default(''),
            }),
          )
          .default([]),
      }),
    )
    .min(1)
    .transform((all) => all.slice(0, 6)),
  pages: z
    .array(z.object({ name: short, aim: z.enum(AIMS).catch('list'), table: z.string() }))
    .default([]),
});
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

const text = (description: string) => ({ type: 'string', description });
export const askApp = (said: string): Question => ({
  told: `You draw a small application for an organisation: a few tables that keep records, and the pages people work on. A person says in a sentence what they want to follow. Propose the simplest application that does it.
- Write every name in the language of the person's sentence. Short, plain words, a capital first.
- One to four tables. A table keeps one kind of thing, named in the plural. Do not repeat in a table what another keeps: link to it.
- Three to eight fields a table, beside its name, which every record has already: never propose a field for the name or title.
- When things move on, one field of kind "steps", with three to five steps in order. Someone in charge: kind "who".
- "link" leads to another table of this application, named exactly in "to".
- Two to five pages. "home" first when there is something to follow each day. Then the purpose that fits: "steps" needs a steps field, "calendar" a date, "plan" two dates, "gallery" a picture. "list" to look for and open. "form" only to fill in. "results" to understand.
- Invent nothing the sentence does not plainly need. Do not speak to the person.`,
  read: `# What the person wants to follow\n${said}`,
  shape: {
    type: 'object',
    properties: {
      language: text("The language of the person's sentence."),
      name: text('What the application is called, in one to three words.'),
      about: text('What it is for, in under eight words.'),
      icon: { type: 'string', enum: ICONS },
      tables: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: text('What it keeps, in the plural.'),
            fields: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: text('The name of the field.'),
                  kind: { type: 'string', enum: [...KINDS] },
                  options: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'The steps in order, or the choices.',
                  },
                  to: text('For a link: the name of the table it leads to.'),
                },
                required: ['name', 'kind'],
              },
            },
          },
          required: ['name', 'fields'],
        },
      },
      pages: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: text('The name of the page in the menu.'),
            aim: { type: 'string', enum: [...AIMS] },
            table: text('The table it shows, named exactly.'),
          },
          required: ['name', 'aim', 'table'],
        },
      },
    },
    required: ['language', 'name', 'about', 'icon', 'tables', 'pages'],
  },
  within: 30_000,
});

const TITLE = { fr: 'Nom', en: 'Name' };
/** What was proposed, made whole: a field that means nothing is left out, a page that cannot be too. */
export function appFrom(raw: unknown, locale: Locale): AppFile {
  const app = Proposed.parse(raw);
  const names = new Set<string>();
  const tables = app.tables
    .filter((t) => !names.has(fold(t.name)) && names.add(fold(t.name)))
    .map((t) => ({ ...t, id: randomUUID() }));
  const tableOf = (name: string) => tables.findIndex((t) => fold(t.name) === fold(name));
  const models = tables.map(({ id, name, fields }) => {
    const seen = new Set([fold(TITLE[locale])]);
    const made = fields.slice(0, 20).flatMap((f, n): FieldInput | [] => {
      if (seen.has(fold(f.name))) return [];
      seen.add(fold(f.name));
      const same = { key: `f${n + 1}`, label: f.name };
      const options = [...new Set(f.options.map((o) => o.trim().slice(0, 60)).filter(Boolean))];
      switch (f.kind) {
        case 'long':
          return { ...same, kind: 'text', long: true };
        case 'email':
        case 'phone':
          return { ...same, kind: 'text', format: f.kind };
        case 'number':
        case 'money':
        case 'date':
        case 'who':
          return { ...same, kind: f.kind };
        case 'yes_no':
          return { ...same, kind: 'checkbox' };
        case 'steps':
        case 'choice':
          if (options.length < 2) return { ...same, kind: 'text' };
          return {
            ...same,
            kind: 'choice',
            options: options.slice(0, 12),
            ...(f.kind === 'steps' && { step: true, start: { value: options[0]! } }),
          };
        case 'link': {
          const to = tables[tableOf(f.to)];
          return to ? { ...same, kind: 'link', model: to.id } : { ...same, kind: 'text' };
        }
        case 'picture':
          return { ...same, kind: 'file', pictures: true };
        case 'file':
          return { ...same, kind: 'file', multiple: true };
        default:
          return { ...same, kind: 'text' };
      }
    });
    const title: FieldInput = { kind: 'text', key: 'title', label: TITLE[locale], required: true };
    return { id, name, fields: [title, ...made] };
  });
  const may = (aim: Aim, table: number) =>
    !missingFor(aim, ModelFields.parse(models[table]!.fields) as Field[]);
  const pages = app.pages
    .slice(0, 8)
    .map((p) => ({ ...p, table: Math.max(0, tableOf(p.table)) }))
    .map((p) => (may(p.aim, p.table) ? p : { ...p, aim: 'list' as const }));
  const file = build(
    {
      name: app.name,
      about: app.about,
      icon: ICONS.includes(app.icon) ? app.icon : 'box',
      models,
      pages: pages.length
        ? pages
        : models.map((m, table) => ({ name: m.name, aim: 'list', table })),
    },
    locale,
  );
  return readApp(file);
}
