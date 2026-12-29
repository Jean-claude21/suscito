// What happened against the straight pace. One measure, one axis.
import { longDay } from '@kete/ui';
import { useEffect, useRef, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { figure, type GoalJ, type StoryJ, whole } from './data.ts';

const HEIGHT = 210;
const EDGE = { left: 46, right: 14, top: 16, bottom: 26 };
const days = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

export function Chart({
  of,
  points,
  today,
}: {
  of: GoalJ;
  points: StoryJ['points'];
  today: string;
}) {
  const box = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(640);
  const [at, look] = useState<number | null>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(Math.max(260, e!.contentRect.width)));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const { start, by, from, target, unit, text } = of.definition;
  const end = today < by ? today : by;
  const known = points.filter((p) => p.day > start && p.day < end);
  const all = [
    { day: start, value: points.find((p) => p.day === start)?.value ?? from },
    ...known,
    ...(of.now !== null && end > start ? [{ day: end, value: of.now }] : []),
  ];
  const drawn = all.length > 1;
  const values = [from, target, ...all.map((p) => p.value)];
  const [least, most] = [Math.min(...values), Math.max(...values)];
  // Close to one another and far from zero, they would all be one flat line.
  const low =
    least > 0 && most - least < least * 0.6
      ? least - (most - least || least) * 0.3
      : Math.min(0, least);
  const high = most + (most - low || 1) * 0.06;
  const x = (day: string) =>
    EDGE.left +
    ((days(day) - days(start)) / (days(by) - days(start))) * (width - EDGE.left - EDGE.right);
  const y = (n: number) =>
    EDGE.top + (1 - (n - low) / (high - low)) * (HEIGHT - EDGE.top - EDGE.bottom);
  const lines = [target, from, (from + target) / 2, low].filter((n, i, list) =>
    list.slice(0, i).every((o) => Math.abs(y(o) - y(n)) > 18),
  );
  const last = all.at(-1)!;
  const shown = at === null ? undefined : all[at];
  return (
    <figure className="gl-c" ref={box}>
      {drawn ? (
        <svg
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={`${text}. ${t('goal_chart', { now: whole(of.now, unit), n: whole(of.standing.expected, unit) })}`}
          onPointerMove={(e) => {
            const here = e.clientX - e.currentTarget.getBoundingClientRect().left;
            const near = all.map((p) => Math.abs(x(p.day) - here));
            look(near.indexOf(Math.min(...near)));
          }}
          onPointerLeave={() => look(null)}
        >
          {lines.map((n) => (
            <g key={n}>
              <line className="grid" x1={EDGE.left} x2={width - EDGE.right} y1={y(n)} y2={y(n)} />
              <text x={EDGE.left - 7} y={y(n) + 4} textAnchor="end">
                {figure(n, '')}
              </text>
            </g>
          ))}
          <path
            className="due"
            d={`M${x(start)} ${y(from)}L${x(by)} ${y(target)}`}
            aria-hidden="true"
          />
          <path
            className="real"
            d={all.map((p, i) => `${i ? 'L' : 'M'}${x(p.day)} ${y(p.value)}`).join('')}
          />
          {shown && shown !== last && (
            <line
              className="here"
              x1={x(shown.day)}
              x2={x(shown.day)}
              y1={EDGE.top}
              y2={HEIGHT - EDGE.bottom}
            />
          )}
          <circle cx={x((shown ?? last).day)} cy={y((shown ?? last).value)} r="4.5" />
          <text x={EDGE.left} y={HEIGHT - 7}>
            {longDay(start)}
          </text>
          <text x={width - EDGE.right} y={HEIGHT - 7} textAnchor="end">
            {longDay(by)}
          </text>
        </svg>
      ) : (
        <p className="tx">{t('goal_no_chart')}</p>
      )}
      {shown && (
        <div
          className="gl-tip"
          style={{
            left: Math.min(Math.max(0, x(shown.day) - 70), width - 170),
          }}
        >
          <b className="num">{whole(shown.value, unit)}</b> {longDay(shown.day)}
        </div>
      )}
      {drawn && (
        <figcaption>
          <span className="is-real">{t('goal_line_real')}</span>
          <span className="is-due">{t('goal_line_due')}</span>
          <details>
            <summary>{t('see_values')}</summary>
            <table className="tb1">
              <tbody>
                {all.map((p) => (
                  <tr key={p.day}>
                    <td>{longDay(p.day)}</td>
                    <td className="num">{whole(p.value, unit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </figcaption>
      )}
    </figure>
  );
}
