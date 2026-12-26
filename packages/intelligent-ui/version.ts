import type { Value } from '@kete/base';
import type { Given, Piece, PieceOf } from '@kete/pieces';

export type Version = Given[Piece['kind']];

/** Where the person starts from: what the agent proposed. */
export function first(piece: Piece): Version {
  switch (piece.kind) {
    case 'form':
      return piece.values as Record<string, Value>;
    case 'choices':
      return piece.picked;
    case 'table':
      return piece.rows.map((values, row) => ({ row, values }));
    case 'steps':
      return piece.steps.map((s) => s.label);
    case 'slots':
      return '';
    case 'text':
      return piece.text;
    case 'picture':
      return piece.marks;
    case 'chart':
    case 'points':
      return '';
  }
}
/** Whether it can be given back as it is. The fields of a form say it by themselves. */
export function complete(piece: Piece, version: Version): boolean {
  if (piece.kind === 'picture')
    return (version as Given['picture']).every((m) => m.text.trim() !== '');
  if (piece.kind === 'form') return true;
  if (piece.kind === 'table') return true;
  return (version as string | string[]).length > 0;
}

/** The piece as the person left it, to be read again later. `value` comes from the server. */
export function answered(piece: Piece, value: unknown): Piece {
  switch (piece.kind) {
    case 'form':
      return { ...piece, values: value as Record<string, unknown> };
    case 'choices':
      return { ...piece, picked: value as string[] };
    case 'table':
      return { ...piece, rows: (value as { rows: PieceOf<'table'>['rows'] }).rows };
    case 'steps':
      return {
        ...piece,
        steps: (value as string[]).map(
          (label) => piece.steps.find((s) => s.label === label) ?? { label },
        ),
      };
    case 'slots':
      return { ...piece, slots: [value as PieceOf<'slots'>['slots'][number]] };
    case 'text':
      return { ...piece, text: value as string };
    case 'picture':
      return { ...piece, marks: value as Given['picture'] };
    case 'chart':
    case 'points':
      return piece;
  }
}
