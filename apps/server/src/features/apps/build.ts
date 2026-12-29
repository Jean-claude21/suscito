// The file of an application from what matters: its tables, its pages by purpose, who keeps it.
import { type Field, ModelFields } from '@kete/base';
import { type Aim, onBoard, type PageInput, type ViewInput } from '@kete/views';
import { tilesFor, viewFor } from './page-made.ts';
import { part } from './part.ts';
import type { AppFileInput } from './shape.ts';
import type { Locale } from './words.ts';

export interface Built extends Omit<AppFileInput, 'suscito' | 'views' | 'boards' | 'pages'> {
  models: NonNullable<AppFileInput['models']>;
  /** `table`: which of the models, by its rank. */
  pages: { name: string; aim: Aim; table: number }[];
}

export function build(app: Built, locale: Locale): AppFileInput {
  let n = 500;
  const next = () => part(++n);
  const views: { id: string; view: ViewInput }[] = [];
  const keep = (view: ViewInput) => {
    const id = next();
    views.push({ id, view });
    return id;
  };
  const boards: NonNullable<AppFileInput['boards']> = [];
  const pages = app.pages.map(({ name, aim, table }): PageInput => {
    const { id: model, name: called, fields } = app.models[table]!;
    const of = { id: model, name: called, fields: ModelFields.parse(fields) as Field[] };
    if (!onBoard(aim)) {
      const view = viewFor(aim, of, name);
      return { id: next(), name, aim, model, views: view ? [keep(view)] : [] };
    }
    const board = next();
    const tiles = tilesFor(aim, of, locale).map((t) => ({ view: keep(t.view), width: t.width }));
    boards.push({ id: board, name, tiles });
    return { id: next(), name, aim, board };
  });
  return { ...app, suscito: 1, views, boards, pages };
}
