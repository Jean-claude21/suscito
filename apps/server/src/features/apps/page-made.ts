// What a page shows on its first day, worked out from the fields of its model.
import { type Field, type Model } from '@kete/base';
import { type Aim, everyRecord, fits, SHAPE_OF, shaped, type View } from '@kete/views';
import { type Locale, WORDS } from './words.ts';

export const live = (m: Pick<Model, 'fields'>) => m.fields.filter((f) => !f.archived) as Field[];
type Of = Pick<Model, 'id' | 'name' | 'fields'>;

/** The view a page opens on. A list needs none: it shows every record. */
export function viewFor(aim: Aim, model: Of, name: string): View | null {
  const shape = SHAPE_OF[aim];
  if (!shape || shape === 'list') return null;
  return shaped({ ...everyRecord(model.id), name: name.slice(0, 60) }, shape, live(model));
}

/** What a board begins with: how many, what it comes to, where they are; or how they share out. */
export function tilesFor(aim: Aim, model: Of, locale: Locale): { view: View; width: number }[] {
  const t = WORDS[locale];
  const fields = live(model);
  const view = (name: string, more: Partial<View>): View => ({
    ...everyRecord(model.id),
    name: name.slice(0, 60),
    ...more,
  });
  const step = fields.find((f) => f.kind === 'choice' && f.step && !f.multiple);
  const by = step ?? fields.find((f) => fits.by(f) && f.kind !== 'who');
  const who = fields.find((f) => f.kind === 'who' && fits.by(f));
  const day = fields.find(fits.date);
  const money = fields.find((f) => f.kind === 'money');
  const chart = (f: Field) => ({
    view: view(t.by(model.name, f), { shape: 'chart' as const, parts: [{ by: f.key }] }),
    width: 2,
  });
  const figures = [
    { view: view(t.all(model.name), { shape: 'number' as const }), width: 1 },
    ...(money
      ? [
          {
            view: view(t.sum(money), {
              shape: 'number' as const,
              measure: { of: 'sum' as const, field: money.key },
            }),
            width: 1,
          },
        ]
      : []),
  ];
  if (aim === 'home')
    return [
      ...figures,
      {
        view: shaped(view(model.name, {}), step ? 'columns' : 'table', fields),
        width: 4,
      },
    ];
  return [
    ...figures,
    ...(by ? [chart(by)] : []),
    ...(who ? [chart(who)] : []),
    ...(day
      ? [
          {
            view: view(t.month(model.name), {
              shape: 'chart' as const,
              parts: [{ by: day.key, step: 'month' as const }],
            }),
            width: 2,
          },
        ]
      : []),
  ];
}
