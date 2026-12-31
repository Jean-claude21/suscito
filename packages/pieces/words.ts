import type { PieceKind } from './pieces.ts';

const COLUMN =
  'columns: [{key (a-z, 0-9, _), label, kind (text, number, money with currency, date, choice with options, checkbox), unit?, editable?, calc?: {do: multiply | add | subtract, of: [keys of columns before it, or numbers]}, total?: true}]';
const LOOKS: Record<PieceKind, string> = {
  form: 'form: several things to fill or to check. fields: [{key, label, kind (text with long?, number, money with currency, date with time?, choice with options and multiple?, checkbox, file, who for a person or an agent), required?, help?}], values?: what you already know, by key',
  choices:
    'choices: to take one option, or several. options: [{label, detail?, picture? (id of a file)}], multiple?, picked?: [labels]',
  table: `table: lines to read, or to correct. ${COLUMN}, rows: [{key: value}], add?: true, remove?: true to let lines come and go. Never calculate yourself: give calc and total`,
  steps:
    'steps: a plan, or an order of things. steps: [{label, detail?, state?: todo | doing | done}]',
  slots: 'slots: one moment among several. slots: [{from: YYYY-MM-DDTHH:MM, to?, note?}]',
  text: 'text: words to read again and correct in place. text',
  chart:
    'chart: numbers to see. labels: [..], series: [{name, values: [one number or null for each label]}], unit? or currency?, along?: time when the labels follow time, line?: true',
  picture:
    'picture: an image with marks on it. file: its id, marks?: [{x, y (0 to 100, from the left and the top), text}]',
  points:
    'points: what deserves attention, the most important first. points: [{label, detail?, tone?: plain | waits | wrong | good, about?: {kind: case | record | request, id}, offers?: [up to 3 things they may ask you in one press, each a short order such as « Write to Paul again »]}]',
};
const HEAD = 'Every piece may have a title and a note.';

/** What an agent is told of the pieces it may use: short, for it reads this every time. */
export const pieceSchema = (kinds: PieceKind[]) => ({
  type: 'object',
  description: `What is put on the screen, by kind. ${HEAD}\n${kinds.map((k) => `- ${LOOKS[k]}`).join('\n')}`,
  properties: { kind: { type: 'string', enum: kinds } },
  required: ['kind'],
  additionalProperties: true,
});
