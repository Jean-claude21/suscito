import type { Aim } from '@kete/views/fits';

type Box = [x: number, y: number, width: number, height: number, lit?: boolean];
const list = (n: number, one: (i: number) => Box | Box[]) =>
  Array.from({ length: n }, (_, i) => one(i)).flatMap((b) =>
    Array.isArray(b[0]) ? (b as Box[]) : [b as Box],
  );

/** What each purpose looks like, drawn small: read before its name is. */
const DRAWN: Record<Aim, Box[]> = {
  home: [
    ...list(2, (i) => [8, 9 + i * 10, 104, 6]),
    ...list(4, (i) => [8 + i * 26.5, 32, 24, 11, i === 0]),
    [8, 48, 50, 18],
    [62, 48, 50, 18],
  ],
  list: [
    ...list(5, (i) => [8, 9 + i * 11.7, 36, 8, i === 1]),
    [50, 9, 38, 6, true],
    [50, 20, 62, 4],
    [50, 28, 62, 4],
    [50, 38, 62, 28],
  ],
  steps: [3, 2, 1, 2].flatMap((n, c): Box[] => [
    [8 + c * 26.5, 9, 14, 3, true],
    ...list(n, (i) => [8 + c * 26.5, 16 + i * 15, 24, 12]),
  ]),
  calendar: list(28, (i) => [
    8 + (i % 7) * 15,
    9 + Math.floor(i / 7) * 14.6,
    13,
    12.5,
    [4, 12, 17].includes(i),
  ]),
  plan: [
    [0, 32],
    [14, 40],
    [35, 27],
    [8, 21],
  ].flatMap(([x, w], i): Box[] => [
    [8, 11 + i * 14, 18, 6],
    [32 + x!, 10 + i * 14, w!, 8, true],
  ]),
  gallery: list(6, (i): Box[] => [
    [8 + (i % 3) * 36, 9 + Math.floor(i / 3) * 31, 32, 20, i === 1],
    [8 + (i % 3) * 36, 31 + Math.floor(i / 3) * 31, 20, 3],
  ]),
  results: [22, 34, 28, 46, 40, 52].map((h, i) => [10 + i * 17, 66 - h, 12, h, i === 5]),
  form: [
    ...list(3, (i): Box[] => [
      [26, 9 + i * 15, 24, 3],
      [26, 14 + i * 15, 68, 7],
    ]),
    [26, 56, 26, 9, true],
  ],
};

export const Drawing = ({ aim }: { aim: Aim }) => (
  <svg className="drw" viewBox="0 0 120 75" aria-hidden="true">
    {DRAWN[aim].map(([x, y, width, height, lit], i) => (
      <rect key={i} className={lit ? 'lit' : ''} {...{ x, y, width, height }} rx="1.500" />
    ))}
  </svg>
);
