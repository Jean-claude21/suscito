import { rounded } from '../attributions/index.ts';

/** The drawing of the base is computed from its models: nothing about it is kept. */
export interface ModelNode {
  id: string;
  fields: { key: string; to?: string }[];
}
export interface ModelBox {
  x: number;
  y: number;
  height: number;
  /** The fields shown, the links first after the title. */
  fields: string[];
  hidden: number;
}
export interface Link {
  from: string;
  field: string;
  to: string;
  d: string;
}
export const MODEL = {
  width: 236,
  head: 42,
  row: 27,
  most: 8,
  more: 24,
  gap: 84,
  space: 30,
  pad: 24,
};

export function layoutModels(models: ModelNode[], room = 0) {
  const known = new Map(models.map((m) => [m.id, m]));
  const targets = (m: ModelNode) =>
    m.fields.flatMap((f) => (f.to && f.to !== m.id && known.has(f.to) ? [f.to] : []));
  const cited = new Set(models.flatMap(targets));
  const linked = models.filter(
    (m) => cited.has(m.id) || m.fields.some((f) => f.to && known.has(f.to)),
  );
  const apart = models.filter((m) => !linked.includes(m));

  // Each one stands just to the right of what cites it, so that lines stay short.
  const citers = new Map(models.map((m) => [m.id, [] as string[]]));
  for (const m of linked) for (const to of targets(m)) citers.get(to)!.push(m.id);
  const place = new Map<string, number>();
  const walking = new Set<string>();
  const measure = (id: string): number => {
    if (place.has(id)) return place.get(id)!;
    if (walking.has(id)) return -1; // a circle ends here
    walking.add(id);
    const at = 1 + Math.max(-1, ...citers.get(id)!.map(measure));
    walking.delete(id);
    place.set(id, at);
    return at;
  };
  linked.forEach((m) => measure(m.id));
  // What nothing cites comes close to the first it cites.
  for (const m of linked)
    if (!citers.get(m.id)!.length && targets(m).length)
      place.set(m.id, Math.max(0, Math.min(...targets(m).map((id) => place.get(id)!)) - 1));
  const last = Math.max(0, ...place.values());
  const columns: ModelNode[][] = Array.from({ length: linked.length ? last + 1 : 0 }, () => []);
  for (const m of linked) columns[place.get(m.id)!]!.push(m);

  // Close to what cites it, so the lines cross less.
  for (let c = 1; c < columns.length; c++) {
    const before = columns.slice(0, c).flat();
    const height = (m: ModelNode) => {
      const at = before.flatMap((b, i) => (targets(b).includes(m.id) ? [i] : []));
      return at.length ? at.reduce((a, b) => a + b, 0) / at.length : before.length;
    };
    const rank = new Map(columns[c]!.map((m) => [m.id, height(m)]));
    columns[c]!.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  }

  const boxes = new Map<string, ModelBox>();
  const column = new Map<string, number>();
  const put = (m: ModelNode, x: number, y: number) => {
    const [title, ...rest] = m.fields;
    const sorted = [...rest.filter((f) => f.to), ...rest.filter((f) => !f.to)];
    // Every link is shown, whatever the length: its line starts there.
    const most = Math.max(MODEL.most, 1 + rest.filter((f) => f.to).length);
    const fields = [...(title ? [title] : []), ...sorted].slice(0, most).map((f) => f.key);
    const hidden = m.fields.length - fields.length;
    const height = MODEL.head + fields.length * MODEL.row + (hidden ? MODEL.more : 0) + 6;
    boxes.set(m.id, { x, y, height, fields, hidden });
    return y + height + MODEL.space;
  };

  // As much space between two columns as there are lines to pass there.
  const used = new Map<number, number>();
  const track = (gap: number) => {
    const n = used.get(gap) ?? 0;
    used.set(gap, n + 1);
    return n;
  };
  interface Route {
    from: string;
    field: string;
    to: string;
    a: number;
    b: number;
    out: [gap: number, track: number];
    in?: [gap: number, track: number];
  }
  columns.forEach((list, c) => list.forEach((m) => column.set(m.id, c)));
  const routes: Route[] = [];
  for (const m of columns.flat())
    for (const f of m.fields) {
      if (!f.to || !column.has(f.to)) continue;
      const [a, b] = [column.get(m.id)!, column.get(f.to)!];
      const near = Math.abs(a - b) <= 1;
      // Gap g is on the left of column g.
      const out = b < a && near ? a : a + 1;
      const base = { from: m.id, field: f.key, to: f.to, a, b };
      if (near) routes.push({ ...base, out: [out, track(out)] });
      else routes.push({ ...base, out: [out, track(out)], in: [b, track(b)] });
    }
  const wide = (gap: number) => Math.max(MODEL.gap, 44 + (used.get(gap) ?? 0) * 7);
  const lefts: number[] = [];
  let x = MODEL.pad + (used.has(0) ? wide(0) : 0);
  columns.forEach((_, c) => {
    if (c) x += wide(c);
    lefts.push(x);
    x += MODEL.width;
  });
  let width = columns.length
    ? x + (used.has(columns.length) ? wide(columns.length) : MODEL.pad)
    : 0;
  const bottoms = columns.map((list, c) =>
    list.reduce((y, m) => put(m, lefts[c]!, y), MODEL.pad as number),
  );
  let floor = Math.max(MODEL.pad, ...bottoms);

  const trackX = ([gap, n]: [number, number]) =>
    (gap < columns.length ? lefts[gap]! - wide(gap) : lefts.at(-1)! + MODEL.width) + 22 + n * 7;
  const arrivals = new Map<string, number>();
  let under = 0;
  const wires: Link[] = routes.map((r) => {
    const s = boxes.get(r.from)!;
    const e = boxes.get(r.to)!;
    const y1 = s.y + MODEL.head + s.fields.indexOf(r.field) * MODEL.row + MODEL.row / 2;
    const n = arrivals.get(r.to) ?? 0;
    arrivals.set(r.to, n + 1);
    const y2 = e.y + 9 + (n % 5) * 6;
    const leaves = r.out[0] === r.a ? s.x : s.x + MODEL.width;
    const tx = trackX(r.out);
    // It arrives on the side it comes from.
    const right = !r.in && r.b <= r.a;
    const x2 = right ? e.x + MODEL.width + 1 : e.x - 1;
    if (!r.in)
      return { ...r, d: rounded([[leaves, y1], [tx, y1], [tx, y2], [x2, y2]]) }; // prettier-ignore
    const low = floor + under++ * 7;
    const ux = trackX(r.in);
    return {
      ...r,
      d: rounded([[leaves, y1], [tx, y1], [tx, low], [ux, low], [ux, y2], [x2, y2]]), // prettier-ignore
    };
  });
  if (under) floor += under * 7 + 20;

  // Those that nothing links, in rows underneath.
  const step = MODEL.width + 24;
  const per = Math.max(1, Math.floor((Math.max(width, room) - MODEL.pad) / step));
  const aside = apart.length ? floor : undefined;
  if (apart.length) {
    let top = floor + (linked.length ? 36 : 0);
    for (let i = 0; i < apart.length; i += per) {
      const row = apart.slice(i, i + per);
      top = Math.max(...row.map((m, k) => put(m, MODEL.pad + k * step, top)));
      width = Math.max(width, MODEL.pad + row.length * step);
    }
    floor = top;
  }
  return { boxes, wires, width, height: floor + 10, aside: linked.length ? aside : undefined };
}
