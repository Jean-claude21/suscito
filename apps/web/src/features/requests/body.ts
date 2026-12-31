// What a request holds, and what one may answer.
import type { Effect, Field, Values } from '@kete/base';
import type { Piece } from '@kete/pieces';
import type { Json } from '../../shared/api.ts';

export type Do = 'accept' | 'refuse' | 'reply' | 'retry' | 'skip' | 'other';
export type Answer = { do: Do; text?: string; values?: Values; piece?: unknown; other?: string };
/** What an answer keeps. `next`: the version that took its place. */
export type Kept = Partial<Answer> & { next?: string };
export interface Body {
  title?: string;
  purpose?: string;
  action?: string;
  problem?: string;
  detail?: string;
  options?: string[];
  fields?: Field[];
  values?: Values;
  effects?: Json<Effect>[];
  piece?: Piece;
  /** What a step would do by itself, once agreed. */
  step?: { does: 'make' | 'change'; model: string; record?: string; titles: string[] };
  /** Why a step could not write. */
  code?: string;
  details?: Record<string, unknown>;
  /** What may be done instead of the action. */
  others?: string[];
  /** The only thing that may be done of it: it cannot be accepted as it is. */
  just?: string;
  /** Theirs alone to decide: it is done in their name. */
  only?: boolean;
  /** No longer asked for: this one is shown, to check. */
  shown?: boolean;
  /** It takes the place of a version that was sent back. */
  before?: {
    id: string;
    version: number;
    wish: string;
    values?: Values;
    effects?: Json<Effect>[];
  };
}
/** Asked for a tool of a connected service. */
export const isTool = (body: Body) => body.action === 'use_tool';
