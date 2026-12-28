/** The company is never drawn by hand: it follows from who depends on whom, and from what each gives. */
export interface Group {
  id: string;
  parent: string | null;
}
/** What one team gives that another waits for. */
export interface Gift {
  from: string;
  to: string;
  what: string[];
}
interface Spot {
  x: number;
  y: number;
}
export interface Flow extends Gift, Spot {
  d: string;
}
export interface Drawing {
  shape: 'tree' | 'circle';
  width: number;
  height: number;
  places: Map<string, Spot>;
  /** Who depends on whom. */
  branches: string[];
  flows: Flow[];
}
export const CARD = { width: 232, height: 132 };
const EDGE = 40;
const GAP = 34;
const TRACK = 30;
const { width: W, height: H } = CARD;

/** Told by the attributions: what one gives and another waits for, when they are not of the same team. */
export function giftsOf(
  jobs: { team: string | null; wakes: string[]; gives: string }[],
  groups: Group[],
): Gift[] {
  const there = new Set(groups.map((g) => g.id));
  const gifts = new Map<string, Gift>();
  for (const a of jobs)
    for (const b of jobs) {
      if (!a.team || !b.team || a.team === b.team || !b.wakes.includes(a.gives)) continue;
      if (!there.has(a.team) || !there.has(b.team)) continue;
      const key = `${a.team} ${b.team}`;
      const gift = gifts.get(key) ?? { from: a.team, to: b.team, what: [] };
      if (!gift.what.includes(a.gives)) gift.what.push(a.gives);
      gifts.set(key, gift);
    }
  return [...gifts.values()];
}

export const draw = (groups: Group[], gifts: Gift[]): Drawing =>
  groups.some((g) => groups.some((up) => up.id === g.parent))
    ? tree(groups, gifts)
    : circle(groups, gifts);

function tree(groups: Group[], gifts: Gift[]): Drawing {
  const known = new Set(groups.map((g) => g.id));
  const under = (id: string | null) =>
    groups.filter((g) => (g.parent && known.has(g.parent) ? g.parent : null) === id);
  const at = new Map<string, { x: number; depth: number }>();
  let right = EDGE;
  const put = (id: string, depth: number): number => {
    const below = under(id).map((g) => put(g.id, depth + 1));
    let x = right;
    if (below.length) x = (below[0]! + below.at(-1)!) / 2;
    else right += W + GAP;
    at.set(id, { x, depth });
    return x;
  };
  under(null).forEach((g) => put(g.id, 0));

  // Where each gift leaves and arrives under a card, side by side, in the order of the other end.
  const ports = new Map<string, number>();
  for (const { id } of groups) {
    const ends = gifts
      .flatMap((g) =>
        g.from === id
          ? [{ key: `${g.from}>${g.to} out`, x: at.get(g.to)!.x }]
          : g.to === id
            ? [{ key: `${g.from}>${g.to} in`, x: at.get(g.from)!.x }]
            : [],
      )
      .sort((a, b) => a.x - b.x || a.key.localeCompare(b.key));
    ends.forEach(({ key }, i) => {
      const x = (W * (i + 1)) / (ends.length + 1);
      // The middle is for those that depend on it.
      ports.set(key, at.get(id)!.x + (Math.abs(x - W / 2) < 10 ? x + 18 : x));
    });
  }
  // A gift runs under the lower of the two, each on a line where it meets no other.
  const lines = new Map<number, [number, number][][]>();
  const runs = gifts
    .map((g) => {
      const x1 = ports.get(`${g.from}>${g.to} out`)!;
      const x2 = ports.get(`${g.from}>${g.to} in`)!;
      const level = Math.max(at.get(g.from)!.depth, at.get(g.to)!.depth);
      return { g, x1, x2, level };
    })
    .sort((a, b) => Math.abs(a.x1 - a.x2) - Math.abs(b.x1 - b.x2))
    .map((run) => {
      const middle = (run.x1 + run.x2) / 2;
      const from = Math.min(run.x1, run.x2, middle - 80);
      const to = Math.max(run.x1, run.x2, middle + 80);
      const here = lines.get(run.level) ?? [];
      lines.set(run.level, here);
      let line = here.findIndex((taken) => taken.every(([a, b]) => to < a || from > b));
      if (line < 0) line = here.push([]) - 1;
      here[line]!.push([from, to]);
      return { ...run, line };
    });
  const deepest = Math.max(...[...at.values()].map((p) => p.depth));
  const tops: number[] = [EDGE];
  const room = (level: number) => {
    const n = lines.get(level)?.length ?? 0;
    return n ? 12 + n * TRACK : 0;
  };
  for (let l = 0; l < deepest; l++) tops.push(tops[l]! + H + room(l) + 80);
  const places = new Map([...at].map(([id, p]) => [id, { x: p.x, y: tops[p.depth]! }]));

  const branches = groups.flatMap((g) => {
    const up = g.parent && places.get(g.parent);
    if (!up) return [];
    const me = places.get(g.id)!;
    return `M${up.x + W / 2} ${up.y + H}V${me.y - 40}H${me.x + W / 2}V${me.y}`;
  });
  const flows = runs.map(({ g, x1, x2, level, line }): Flow => {
    const y = tops[level]! + H + 26 + line * TRACK;
    const [a, b] = [places.get(g.from)!, places.get(g.to)!];
    return { ...g, x: (x1 + x2) / 2, y, d: `M${x1} ${a.y + H}V${y}H${x2}V${b.y + H + 7}` };
  });
  return {
    shape: 'tree',
    width: right - GAP + EDGE,
    height: tops[deepest]! + H + room(deepest) + EDGE,
    places,
    branches,
    flows,
  };
}

function circle(groups: Group[], gifts: Gift[]): Drawing {
  const n = groups.length;
  const round = (size: number): Spot[] =>
    groups.map((_, i) => {
      // Two stand side by side; more begin at the top.
      const a = (n === 2 ? Math.PI : -Math.PI / 2) + (i * 2 * Math.PI) / n;
      return n === 1
        ? { x: 0, y: 0 }
        : { x: size * 300 * Math.cos(a), y: size * 195 * Math.sin(a) };
    });
  const meet = (spots: Spot[]) =>
    spots.some((a, i) =>
      spots.some((b, j) => j > i && Math.abs(a.x - b.x) < W + 30 && Math.abs(a.y - b.y) < H + 30),
    );
  let size = 1;
  while (meet(round(size))) size += 0.1;
  const spots = round(size);
  const left = Math.min(0, ...spots.map((p) => p.x));
  const top = Math.min(0, ...spots.map((p) => p.y));
  const places = new Map(
    groups.map((g, i) => [g.id, { x: spots[i]!.x - left + EDGE, y: spots[i]!.y - top + EDGE }]),
  );
  const flows = gifts.map((g): Flow => {
    const a = places.get(g.from)!;
    const b = places.get(g.to)!;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const far = Math.hypot(dx, dy);
    const [ux, uy] = [dx / far, dy / far];
    // What goes and what comes back run side by side.
    const [nx, ny] = [-uy * 14, ux * 14];
    const edge = (p: Spot, way: 1 | -1) => {
      const out = Math.min((W / 2 + 7) / Math.abs(ux || 1e-6), (H / 2 + 7) / Math.abs(uy || 1e-6));
      return {
        x: p.x + W / 2 + nx + ux * out * way,
        y: p.y + H / 2 + ny + uy * out * way,
      };
    };
    const [s, e] = [edge(a, 1), edge(b, -1)];
    return {
      ...g,
      x: s.x + (e.x - s.x) * 0.36,
      y: s.y + (e.y - s.y) * 0.36,
      d: `M${s.x} ${s.y}L${e.x} ${e.y}`,
    };
  });
  const all = [...places.values()];
  return {
    shape: 'circle',
    width: Math.max(0, ...all.map((p) => p.x)) + W + EDGE,
    height: Math.max(0, ...all.map((p) => p.y)) + H + EDGE,
    places,
    branches: [],
    flows,
  };
}
