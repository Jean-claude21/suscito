// What stands on the screen, said so that it can be shown to someone: marks on the page, read when asked.
import type { View } from '@kete/views';
import type { Pointed, PointedInput } from '@kete/work';
import type { Json } from './api.ts';

export type Shown = Json<Pointed>;

/** Marks an element as something one may show. */
export const pointed = (what: PointedInput) => ({ 'data-pt': JSON.stringify(what) });
/** Marks where the page stands: what one looks at when one shows nothing in particular. */
export const pagePointed = (what: PointedInput) => ({ ...pointed(what), 'data-page': '' });

/** Only what counts for reading it again: how it is drawn does not. */
export const viewPointed = (view: View, label = view.name): Shown => ({
  label: label.slice(0, 120) || '…',
  holds: [
    {
      model: view.model,
      where: view.where,
      parts: [],
      ...(['chart', 'number'].includes(view.shape) && {
        measure: view.measure,
        ...(view.shape === 'chart' && { parts: view.parts }),
      }),
    },
  ],
});

const read = (el: HTMLElement | null | undefined): Shown | undefined =>
  el?.dataset.pt ? (JSON.parse(el.dataset.pt) as Shown) : undefined;

const MARKS = '[data-pt], [data-row]';
/** Everything one may show now. */
export const marksHere = () =>
  [...document.querySelectorAll<HTMLElement>('#main [data-pt], #main [data-row]')].filter(
    (el) => el.dataset.page === undefined,
  );
export const markAt = (el: Element) => el.closest<HTMLElement>(MARKS);
/** What this mark says. A record of a list only knows its name: its table is said around it. */
export function shownBy(mark: HTMLElement): Shown | undefined {
  if (mark.dataset.pt) return read(mark);
  const model = read(mark.parentElement?.closest<HTMLElement>('[data-pt]'))?.holds[0]?.model;
  const { row, name = '' } = mark.dataset;
  if (!model || !row) return undefined;
  return {
    label: name.slice(0, 120) || '…',
    holds: [{ model, record: row, where: [], parts: [] }],
  };
}
/** What the page itself shows, with its filters of this moment. */
export const pageShown = () => read(document.querySelector<HTMLElement>('#main [data-page]'));
