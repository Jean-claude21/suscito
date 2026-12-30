/** The diagram is never drawn by hand: it follows from what wakes each attribution and what it gives. */
export interface Node {
  id: string;
  /** The lane it stands in. */
  holder: string;
  wakes: string[];
  gives: string;
  /** Those it wakes by what it writes in a table. */
  through?: string[];
  /** Among them, those that look at what it writes. */
  moves?: string[];
}
export interface Place {
  x: number;
  y: number;
  lane: number;
  row: number;
}
export interface Wire {
  from: string;
  to: string;
  d: string;
}
export const BOX = { height: 90, fact: 24, pitch: 156, top: 14 };

export const takers = (nodes: Node[], fact: string) => nodes.filter((n) => n.wakes.includes(fact));
const leads = (a: Node, b: Node) => b.wakes.includes(a.gives) || !!a.through?.includes(b.id);
/** What comes after one: woken by what it gives, or by what it writes. */
export const after = (nodes: Node[], n: Node) => nodes.filter((o) => leads(n, o));
const before = (nodes: Node[], n: Node) => nodes.filter((o) => o !== n && leads(o, n));

/** How far down each one is: after what wakes it, and never two on the same place of a lane. */
export function rowsOf(nodes: Node[]): Map<string, number> {
  const depth = new Map<string, number>();
  const walking = new Set<string>();
  const measure = (n: Node): number => {
    const known = depth.get(n.id);
    if (known !== undefined) return known;
    if (walking.has(n.id)) return -1; // a circle ends here
    walking.add(n.id);
    const d = 1 + Math.max(-1, ...before(nodes, n).map(measure));
    walking.delete(n.id);
    depth.set(n.id, d);
    return d;
  };
  nodes.forEach(measure);
  const taken = new Set<string>();
  const place = (n: Node, row: number) => `${n.holder}|${row}`;
  const rows = new Map<string, number>();
  for (const n of [...nodes].sort((a, b) => depth.get(a.id)! - depth.get(b.id)!)) {
    const above = before(nodes, n).filter((b) => depth.get(b.id)! < depth.get(n.id)!);
    let row = Math.max(depth.get(n.id)!, ...above.map((b) => (rows.get(b.id) ?? -1) + 1));
    while (taken.has(place(n, row))) row++;
    taken.add(place(n, row));
    rows.set(n.id, row);
  }
  // A source sits just above what it wakes, so its wire stays short.
  for (const n of nodes.filter((o) => !before(nodes, o).length)) {
    const next = after(nodes, n).map((b) => rows.get(b.id)!);
    const at = rows.get(n.id)!;
    let row = next.length ? Math.min(...next) - 1 : at;
    while (row > at && taken.has(place(n, row))) row--;
    if (row > at) {
      taken.delete(place(n, at));
      taken.add(place(n, row));
      rows.set(n.id, row);
    }
  }
  return rows;
}

type Point = [number, number];
/** A line of straight segments, its corners rounded. */
export function rounded(points: Point[], radius = 8): string {
  const p = points.filter((a, i) => !i || a[0] !== points[i - 1]![0] || a[1] !== points[i - 1]![1]);
  let d = `M${p[0]}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1]!, p[i]!, p[i + 1]!];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    const from: Point = [b[0] - ((b[0] - a[0]) / l1) * r, b[1] - ((b[1] - a[1]) / l1) * r];
    const to: Point = [b[0] + ((c[0] - b[0]) / l2) * r, b[1] + ((c[1] - b[1]) / l2) * r];
    d += `L${from}Q${b} ${to}`;
  }
  return `${d}L${p.at(-1)}`;
}

export function layout(nodes: Node[], lanes: string[], width: number) {
  const rows = rowsOf(nodes);
  const lane = Math.max(176, Math.min(250, Math.floor(width / Math.max(lanes.length, 1))));
  const places = new Map<string, Place>();
  for (const n of nodes) {
    const i = Math.max(0, lanes.indexOf(n.holder));
    const row = rows.get(n.id)!;
    places.set(n.id, { x: i * lane + lane / 2, y: BOX.top + row * BOX.pitch, lane: i, row });
  }
  const wires: Wire[] = [];
  const tracks = new Map<number, string[]>();
  const channels = new Map<number, number>();
  for (const a of nodes)
    for (const b of after(nodes, a)) {
      if (a === b) continue;
      const s = places.get(a.id)!;
      const e = places.get(b.id)!;
      const into = before(nodes, b);
      const x2 = e.x + (into.indexOf(a) - (into.length - 1) / 2) * 26;
      const y1 = s.y + BOX.height + BOX.fact - 3;
      const y2 = e.y - 1;
      // Those that leave the same row each have a track of their own.
      const track = tracks.get(s.row) ?? [];
      if (!track.includes(a.id)) track.push(a.id);
      tracks.set(s.row, track);
      const ty = y1 + 11 + track.indexOf(a.id) * 7;
      let points: Point[];
      if (e.row === s.row + 1)
        points =
          Math.abs(s.x - x2) < 2
            ? [
                [s.x, y1],
                [s.x, y2],
              ]
            : [
                [s.x, y1],
                [s.x, ty],
                [x2, ty],
                [x2, y2],
              ];
      else {
        // Further, or back up: along the edge of the lane, never through a box.
        const edge = e.lane + (s.x <= e.x ? 0 : 1);
        const used = channels.get(edge) ?? 0;
        channels.set(edge, used + 1);
        const cx = Math.max(6, edge * lane + used * 6);
        const above = e.y - 16;
        points = [
          [s.x, y1],
          [s.x, ty],
          [cx, ty],
          [cx, above],
          [x2, above],
          [x2, y2],
        ];
      }
      wires.push({ from: a.id, to: b.id, d: rounded(points) });
    }
  const height = BOX.top + (Math.max(-1, ...rows.values()) + 1) * BOX.pitch - 20;
  return { lane, box: lane - 30, places, wires, width: lane * lanes.length, height };
}

/** Follows one event, or what comes `first`, step by step, each attribution once. */
export function trail(
  nodes: Node[],
  fact: string,
  first = takers(nodes, fact),
): { id: string; from: string | null }[] {
  const out: { id: string; from: string | null }[] = [];
  const queue = first.map((n) => ({ id: n.id, from: null as string | null }));
  while (queue.length) {
    const step = queue.shift()!;
    if (out.some((o) => o.id === step.id)) continue;
    out.push(step);
    const own = nodes.find((n) => n.id === step.id)!;
    queue.push(...after(nodes, own).map((n) => ({ id: n.id, from: step.id })));
  }
  return out;
}

export type Doubt = { id: string; kind: 'dead' | 'loop'; fact?: string };
/** What deserves a second look before it goes wrong. */
export function doubts(nodes: Node[], outside: string[]): Doubt[] {
  const given = new Set([...outside, ...nodes.map((n) => n.gives)]);
  const found: Doubt[] = [];
  for (const n of nodes)
    for (const fact of n.wakes) if (!given.has(fact)) found.push({ id: n.id, kind: 'dead', fact });
  const tight = nodes.map((n) => ({ ...n, through: n.moves ?? n.through ?? [] }));
  const loop = tight.find((n) => trail(tight, n.gives, after(tight, n)).some((s) => s.id === n.id));
  if (loop) found.push({ id: loop.id, kind: 'loop' });
  return found;
}
