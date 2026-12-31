// What moved between two versions of the same thing: compared here, never told by the agent.
import type { Effect, Value, Values } from '@kete/base';
import type { Json } from '../../shared/api.ts';

export interface Bit {
  how: 'out' | 'in';
  text: string;
}
/** Beyond, comparing every sentence with every other would hold the screen. */
const MOST = 600;

/** A text in sentences and lines, as one reads it. */
const cut = (text: string) =>
  text
    .split(/(?<=[.?!…])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

/** The sentences that left and those that came, in the order of the text. */
export function sentences(was: string, now: string): Bit[] {
  let a = cut(was);
  let b = cut(now);
  while (a.length && b.length && a[0] === b[0]) [a, b] = [a.slice(1), b.slice(1)];
  while (a.length && b.length && a.at(-1) === b.at(-1)) [a, b] = [a.slice(0, -1), b.slice(0, -1)];
  if (a.length > MOST || b.length > MOST) {
    const [old, fresh] = [new Set(a), new Set(b)];
    return [
      ...a.filter((s) => !fresh.has(s)).map((text): Bit => ({ how: 'out', text })),
      ...b.filter((s) => !old.has(s)).map((text): Bit => ({ how: 'in', text })),
    ];
  }
  // The longest run of sentences both have, from the end.
  const long = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      long[i]![j] =
        a[i] === b[j] ? long[i + 1]![j + 1]! + 1 : Math.max(long[i + 1]![j]!, long[i]![j + 1]!);
  const bits: Bit[] = [];
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length)
    if (i < a.length && j < b.length && a[i] === b[j]) {
      i++;
      j++;
    } else if (i < a.length && (j === b.length || long[i + 1]![j]! >= long[i]![j + 1]!))
      bits.push({ how: 'out', text: a[i++]! });
    else bits.push({ how: 'in', text: b[j++]! });
  return bits;
}

export interface MovedValue {
  key: string;
  was: Value | undefined;
  now: Value | undefined;
  /** For a text, sentence by sentence. */
  bits?: Bit[];
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const prose = (v: unknown) => typeof v === 'string' && (v.length > 60 || v.includes('\n'));

/** What changed of these keys, in their order. */
export function movedValues(was: Values = {}, now: Values = {}, order: string[] = []) {
  const keys = [...new Set([...order, ...Object.keys(now), ...Object.keys(was)])];
  return keys
    .filter((key) => !same(was[key], now[key]))
    .map((key): MovedValue => {
      const pair = { key, was: was[key], now: now[key] };
      if (typeof pair.was !== 'string' || typeof pair.now !== 'string') return pair;
      return prose(pair.was) || prose(pair.now)
        ? { ...pair, bits: sentences(pair.was, pair.now) }
        : pair;
    });
}

/** What leaves for a service is one text that holds several: compared one by one. */
export function toolValues(values: Values = {}): Values {
  try {
    const input = JSON.parse(String(values.input)) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(input).map(([key, v]) => [
        key,
        typeof v === 'string' ? v : JSON.stringify(v, null, 2),
      ]),
    );
  } catch {
    return { '': String(values.input ?? '') };
  }
}

type Made = Json<Effect>;
export interface MovedEffect {
  /** The model whose fields say how to read the values; null when the shape itself moved. */
  model: string | null;
  values: MovedValue[];
  /** The names of the fields that this version adds, or no longer does. */
  more: string[];
  less: string[];
  /** What it was called, and is now. */
  named?: [string, string];
  /** Something else of the shape moved, that is not told here. */
  other?: boolean;
}
const shown = (e: Made | undefined) =>
  e?.on === 'model' ? (e.after?.fields ?? []).filter((f) => !f.archived).map((f) => f.label) : [];
const kept = (e: Made | undefined) =>
  e?.on === 'record' ? ((e.after?.values ?? {}) as Values) : {};

const named = (a: Made | undefined, b: Made | undefined): { named?: [string, string] } => {
  const names = [a, b].map((e) => (e?.on === 'model' ? e.after?.name : undefined));
  return names[0] && names[1] && names[0] !== names[1] ? { named: [names[0], names[1]] } : {};
};

/** What moved between two proposed changes, one effect beside the other. */
export function movedEffects(was: Made[] = [], now: Made[] = []): MovedEffect[] {
  return Array.from({ length: Math.max(was.length, now.length) }, (_, i): MovedEffect => {
    const [a, b] = [was[i], now[i]];
    const any = b ?? a!;
    const moved: MovedEffect = {
      model: any.on === 'record' ? any.model : null,
      values: movedValues(kept(a), kept(b)),
      more: shown(b).filter((f) => !shown(a).includes(f)),
      less: shown(a).filter((f) => !shown(b).includes(f)),
      ...named(a, b),
    };
    const quiet = !moved.more.length && !moved.less.length && !moved.named;
    if (any.on === 'model' && quiet && !same(a?.after, b?.after)) moved.other = true;
    return moved;
  }).filter((m) => m.values.length || m.more.length || m.less.length || m.named || m.other);
}

/** Whether a text is long enough for one to want it shorter, or said otherwise. */
export const hasProse = (values: Values = {}) => Object.values(values).some(prose);
