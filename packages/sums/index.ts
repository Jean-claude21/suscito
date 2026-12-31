/** What a column holds, as far as counting goes. */
export interface Column {
  key: string;
  kind: string;
  currency?: string | undefined;
  /** Worked out from the columns before it, and from numbers. */
  calc?: Calc | Share | undefined;
  /** Added up under the table. */
  total?: boolean | undefined;
}
export interface Calc {
  do: 'multiply' | 'add' | 'subtract';
  of: (string | number)[];
}
/** So many per cent, read in a column, of an amount that stands beside the lines. */
export interface Share {
  share: string;
  by: string;
}
export type Line = Record<string, unknown>;

/** A decimal without a float: 12.50 is 1250 with two decimals. */
interface Exact {
  n: bigint;
  s: number;
}
/** Decimals kept for a number; an amount has two. */
const FINE = 6;

function exact(raw: unknown): Exact | undefined {
  const given = typeof raw === 'object' && raw !== null && 'amount' in raw ? raw.amount : raw;
  if (typeof given === 'number' && !Number.isFinite(given)) return undefined;
  // Very small and very large numbers are written with a power: spelled out here.
  const text = typeof given === 'number' && /e/.test(String(given)) ? given.toFixed(12) : given;
  const m = /^\s*(-?)(\d+)(?:\.(\d+))?\s*$/.exec(String(text ?? ''));
  if (!m) return undefined;
  const after = m[3] ?? '';
  return { n: BigInt(`${m[1]}${m[2]}${after}`), s: after.length };
}
const scaled = ({ n, s }: Exact, to: number) => n * 10n ** BigInt(to - s);
function join(a: Exact, b: Exact, how: Calc['do']): Exact {
  if (how === 'multiply') return { n: a.n * b.n, s: a.s + b.s };
  const s = Math.max(a.s, b.s);
  const [x, y] = [scaled(a, s), scaled(b, s)];
  return { n: how === 'add' ? x + y : x - y, s };
}
/** Half a unit goes away from zero, as on paper. */
function rounded(e: Exact, to: number): Exact {
  if (e.s <= to) return { n: scaled(e, to), s: to };
  const by = 10n ** BigInt(e.s - to);
  const half = by / 2n;
  return { n: (e.n < 0n ? e.n - half : e.n + half) / by, s: to };
}
function written({ n, s }: Exact): string {
  const digits = String(n < 0n ? -n : n).padStart(s + 1, '0');
  const sign = n < 0n ? '-' : '';
  return s ? `${sign}${digits.slice(0, -s)}.${digits.slice(-s)}` : `${sign}${digits}`;
}
const asValue = (e: Exact, { kind, currency }: Column) =>
  kind === 'money'
    ? { amount: written(rounded(e, 2)), currency: currency ?? 'EUR' }
    : Number(written(rounded(e, FINE)));

/**
 * Each part is what the whole comes to so far, less what the parts before it took: rounding never
 * loses nor makes a cent, and a hundred per cent is the whole.
 */
function sharesOf(columns: Column[], lines: Line[], beside: Line) {
  const found = new Map<string, (Exact | undefined)[]>();
  for (const { key, kind, calc } of columns) {
    if (!calc || !('share' in calc)) continue;
    const whole = exact(beside[calc.share]);
    const fine = kind === 'money' ? 2 : FINE;
    let far: Exact = { n: 0n, s: 0 };
    let taken: Exact = { n: 0n, s: fine };
    found.set(
      key,
      lines.map((line) => {
        const part = exact(line[calc.by]);
        if (!whole || !part) return undefined;
        far = join(far, part, 'add');
        const { n, s } = join(whole, far, 'multiply');
        const now = rounded({ n, s: s + 2 }, fine);
        const own = join(now, taken, 'subtract');
        taken = now;
        return own;
      }),
    );
  }
  return found;
}

/** What it comes to when `whole` is spread as `far` is in `all`. */
function spread(whole: Exact, far: Exact, all: Exact, fine: number): Exact {
  const s = Math.max(far.s, all.s);
  const [f, a] = [scaled(far, s), scaled(all, s)];
  const n = scaled(whole, Math.max(whole.s, fine)) * f * (a < 0n ? -1n : 1n);
  const by = (a < 0n ? -a : a) * 10n ** BigInt(Math.max(whole.s, fine) - fine);
  return { n: (n < 0n ? n - by / 2n : n + by / 2n) / by, s: fine };
}

/**
 * One line for each value of a column, in the order they come, with the others added up. With a `whole`,
 * a column comes to that amount instead, spread in the same proportions, to the last cent.
 */
export function grouped(
  columns: Column[],
  by: string,
  take: { as: string; from: string; whole?: string | undefined }[],
  lines: Line[],
  beside: Line,
): Line[] {
  const one = take.find((t) => t.as === by)?.from;
  if (one === undefined) return [];
  const groups = new Map<string, Line[]>();
  for (const line of lines) {
    const key = JSON.stringify(line[one] ?? null);
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  const all = [...groups.values()];
  const made = all.map(([first]): Line => (first![one] === undefined ? {} : { [by]: first![one] }));
  for (const { as, from, whole } of take) {
    const column = columns.find((c) => c.key === as);
    if (as === by || !column) continue;
    const fine = column.kind === 'money' ? 2 : FINE;
    const sums = all.map((group) =>
      group
        .flatMap((line) => exact(line[from]) ?? [])
        .reduce<Exact>((a, b) => join(a, b, 'add'), { n: 0n, s: fine }),
    );
    const total = sums.reduce((a, b) => join(a, b, 'add'), { n: 0n, s: fine });
    const wanted = whole === undefined ? undefined : exact(beside[whole]);
    let far: Exact = { n: 0n, s: fine };
    let taken: Exact = { n: 0n, s: fine };
    sums.forEach((sum, i) => {
      let own = sum;
      if (wanted && total.n) {
        far = join(far, sum, 'add');
        const now = spread(wanted, far, total, fine);
        own = join(now, taken, 'subtract');
        taken = now;
      }
      made[i]![as] = asValue(own, column);
    });
  }
  return made;
}

/**
 * The lines with their calculated columns, and the totals. A cell left empty gives no result: nothing
 * is made up. A total adds what is shown, so it can be checked by hand.
 */
export function worked(
  columns: Column[],
  lines: Line[],
  /** What stands beside the lines. Without it, a share is left as it is. */
  beside?: Line,
): { lines: Line[]; totals: Line } {
  const shares = beside ? sharesOf(columns, lines, beside) : undefined;
  const done = lines.map((given, i) => {
    const line = { ...given };
    for (const column of columns) {
      if (!column.calc) continue;
      if ('share' in column.calc) {
        if (!shares) continue;
        const part = shares.get(column.key)![i];
        if (part) line[column.key] = asValue(part, column);
        else delete line[column.key];
        continue;
      }
      const parts = column.calc.of.map((p) => exact(typeof p === 'number' ? p : line[p]));
      const all = parts.every((p) => p !== undefined);
      const { do: how } = column.calc;
      if (all && parts.length)
        line[column.key] = asValue(
          parts.reduce((a, b) => join(a, b, how)),
          column,
        );
      else delete line[column.key];
    }
    return line;
  });
  const totals: Line = {};
  for (const column of columns) {
    if (!column.total) continue;
    const cells = done.flatMap((line) => exact(line[column.key]) ?? []);
    totals[column.key] = asValue(
      cells.reduce((a, b) => join(a, b, 'add'), { n: 0n, s: 0 }),
      column,
    );
  }
  return { lines: done, totals };
}
