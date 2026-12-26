import type { Field, Measure } from '@kete/base';
import { IconButton } from '@kete/ui';
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { type Bar, sayFigure, sayTick, type Series, adds, ticks } from './figures.ts';
import { t } from './texts.ts';

const ink = (s: Series): CSSProperties => ({
  background: s.colour < 0 ? 'var(--wire)' : `var(--vw-${s.colour + 1})`,
});
const stroke = (s: Series) => (s.colour < 0 ? 'var(--wire)' : `var(--vw-${s.colour + 1})`);
const called = (s: Series) => s.label || t('others');

export interface ChartProps {
  name: string;
  bars: Bar[];
  series: Series[];
  measure: Measure;
  /** What is measured, when it is a field. */
  field?: Field | undefined;
  /** Along time, the bars stand; else they lie, and their names are read whole. */
  along: boolean;
  line: boolean;
  undated?: number;
  height?: number;
  /** Shows the records behind a bar. */
  onOpen?: ((key: string | null) => void) | undefined;
}

/** Bars or lines, and the same as a table. */
export function Chart(props: ChartProps) {
  const { name, bars, series, measure, field, undated } = props;
  const [table, setTable] = useState(false);
  const say = (v: number | null) => sayFigure(v, measure, field);
  const several = series.length > 1;
  // A line says how it goes: it needs a time, and more than one moment.
  const line = props.along && (props.line || (several && !adds(measure))) && bars.length > 1;
  return (
    <figure className="vw-chart" aria-label={name}>
      <div className="vw-ch-h">
        {several && (
          <ul className="vw-leg">
            {series.map((s) => (
              <li key={`${s.key}`}>
                <i style={ink(s)} className={line ? 'ln' : ''} />
                {called(s)}
              </li>
            ))}
          </ul>
        )}
        <IconButton
          small
          icon={table ? 'chart' : 'table'}
          name={t(table ? 'as_chart' : 'as_table')}
          onClick={() => setTable(!table)}
        />
      </div>
      {!bars.length ? (
        <p className="vw-no">{t('nothing')}</p>
      ) : table ? (
        <div className="tw" tabIndex={0} role="region" aria-label={name}>
          <table>
            <thead>
              <tr>
                <th />
                {several ? (
                  series.map((s) => (
                    <th key={`${s.key}`} className="vw-n">
                      {called(s)}
                    </th>
                  ))
                ) : (
                  <th className="vw-n">{t('total')}</th>
                )}
              </tr>
            </thead>
            <tbody>
              {bars.map((b) => (
                <tr key={`${b.key}`}>
                  <td>{b.label}</td>
                  {b.parts.map((v, i) => (
                    <td key={i} className="vw-n">
                      {say(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : props.along ? (
        <Standing {...props} line={line} say={say} />
      ) : (
        <Lying {...props} say={say} />
      )}
      {!!undated && <figcaption>{t('undated', { n: undated })}</figcaption>}
    </figure>
  );
}
type Inner = ChartProps & { say(v: number | null): string };
const sum = (b: Bar) => b.parts.reduce<number>((n, v) => n + (v ?? 0), 0);
const told = (b: Bar, series: Series[], say: Inner['say']) =>
  `${b.label} : ${
    series.length > 1
      ? b.parts.map((v, i) => `${called(series[i]!)} ${say(v)}`).join(', ')
      : say(b.parts[0] ?? null)
  }`;

/** What one points at, in words. */
function Tip({
  bar,
  series,
  say,
  total,
}: {
  bar: Bar;
  series: Series[];
  say: Inner['say'];
  total: boolean;
}) {
  return (
    <>
      <span>{bar.label}</span>
      {series.length > 1 ? (
        <>
          {bar.parts.map((v, i) =>
            v === null || (v === 0 && total) ? null : (
              <span key={i} className="vw-tr">
                <i style={ink(series[i]!)} />
                <b>{say(v)}</b> {called(series[i]!)}
              </span>
            ),
          )}
          {total && (
            <span className="vw-tr">
              <b>{say(sum(bar))}</b> {t('total')}
            </span>
          )}
        </>
      ) : (
        <b>{say(bar.parts[0] ?? null)}</b>
      )}
    </>
  );
}

/** Names on the left, bars to the right: as many as there are. */
function Lying({ bars, series, measure, onOpen, say }: Inner) {
  const whole = adds(measure);
  const top =
    Math.max(...bars.flatMap((b) => (whole ? [sum(b)] : b.parts.map((v) => v ?? 0))), 0) || 1;
  const width = (v: number | null) => `${(Math.max(v ?? 0, 0) / top) * 100}%`;
  return (
    <ul className="vw-lie">
      {bars.map((b) => {
        const inside = (
          <>
            <span className="vw-lab" title={b.label}>
              {b.label}
            </span>
            <span className="vw-trk">
              {whole ? (
                <span className="vw-bar" style={{ width: `calc((100% - 84px) * ${sum(b) / top})` }}>
                  {b.parts.map((v, i) =>
                    v ? <i key={i} style={{ ...ink(series[i]!), flexGrow: v }} /> : null,
                  )}
                </span>
              ) : (
                <span className="vw-each">
                  {b.parts.map((v, i) => (
                    <i key={i} style={{ ...ink(series[i]!), width: width(v) }} />
                  ))}
                </span>
              )}
              {(whole || series.length === 1) && (
                <b>{say(whole ? sum(b) : (b.parts[0] ?? null))}</b>
              )}
            </span>
            <span className="vw-tip">
              <Tip bar={b} series={series} say={say} total={whole} />
            </span>
          </>
        );
        return (
          <li key={`${b.key}`}>
            {onOpen ? (
              <button type="button" aria-label={told(b, series, say)} onClick={() => onOpen(b.key)}>
                {inside}
              </button>
            ) : (
              <div>{inside}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Along time. */
function Standing({ bars, series, measure, field, line, height = 240, onOpen, say }: Inner) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [at, point] = useState<number | null>(null);
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(Math.floor(e!.contentRect.width)));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const stacked = !line && adds(measure);
  const all = bars.flatMap((b) => (stacked ? [sum(b)] : b.parts.filter((v) => v !== null)));
  const marks = ticks(Math.min(0, ...all), Math.max(0, ...all), measure.of === 'count');
  const [low, high] = [marks[0]!, marks.at(-1)!];
  const names = marks.map((m) => sayTick(m, measure, field));
  const left = Math.max(...names.map((n) => n.length)) * 6.6 + 12;
  const [top, foot] = [10, 24];
  const tall = height - top - foot;
  const y = (v: number) => top + tall * (1 - (v - low) / (high - low));
  const band = Math.max((width - left - 6) / bars.length, 1);
  const thick = Math.min(24, Math.max(band - Math.min(band * 0.35, 12), 1));
  const x = (i: number) => left + band * (i + 0.5);
  // A name every so often: they never touch.
  const widest = Math.max(...bars.map((b) => b.label.length)) * 6.4 + 14;
  const every = Math.max(1, Math.ceil(widest / band));
  const path = (i: number) => {
    let up = false;
    return bars
      .map((b, n) => {
        const v = b.parts[i];
        if (v === null || v === undefined) return ((up = false), '');
        const step = `${up ? 'L' : 'M'}${x(n).toFixed(1)} ${y(v).toFixed(1)}`;
        up = true;
        return step;
      })
      .join('');
  };
  return (
    <div ref={box} className="vw-std" style={{ height }} onPointerLeave={() => point(null)}>
      {width > 0 && (
        <svg width={width} height={height}>
          {marks.map((m, i) => (
            <g key={m} aria-hidden="true">
              <line className="vw-grid" x1={left} x2={width} y1={y(m)} y2={y(m)} />
              <text className="vw-tick" x={left - 8} y={y(m) + 4} textAnchor="end">
                {names[i]}
              </text>
            </g>
          ))}
          {bars.map((b, i) => (
            <g
              key={`${b.key}`}
              tabIndex={0}
              role={onOpen ? 'button' : 'img'}
              aria-label={told(b, series, say)}
              className={`vw-band ${at === i ? 'on' : ''} ${onOpen ? 'may' : ''}`}
              onPointerEnter={() => point(i)}
              onFocus={() => point(i)}
              onBlur={() => point(null)}
              onClick={() => onOpen?.(b.key)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                onOpen?.(b.key);
              }}
            >
              <rect className="vw-hit" x={x(i) - band / 2} y={0} width={band} height={height} />
              {!line && <Stack bar={b} {...{ series, stacked, thick, y }} x={x(i)} />}
              {i % every === 0 && (
                <text className="vw-tick" x={x(i)} y={height - 7} textAnchor="middle">
                  {b.label}
                </text>
              )}
            </g>
          ))}
          {line &&
            series.map((s, i) => (
              <g key={`${s.key}`} aria-hidden="true" className="vw-path">
                <path d={path(i)} stroke={stroke(s)} />
                {bars.map((b, n) => {
                  const v = b.parts[i];
                  // A lone moment has no line: a point keeps it seen.
                  const lone = bars[n - 1]?.parts[i] == null && bars[n + 1]?.parts[i] == null;
                  return v != null && (at === n || lone || n === bars.length - 1) ? (
                    <circle key={n} cx={x(n)} cy={y(v)} r={4} fill={stroke(s)} />
                  ) : null;
                })}
              </g>
            ))}
          {line && at !== null && (
            <line className="vw-cross" x1={x(at)} x2={x(at)} y1={top} y2={top + tall} />
          )}
        </svg>
      )}
      {at !== null && bars[at] && (
        <div
          className="vw-tip up"
          style={x(at) > width / 2 ? { right: width - x(at) + 14 } : { left: x(at) + 14 }}
        >
          <Tip bar={bars[at]} series={series} say={say} total={stacked} />
        </div>
      )}
    </div>
  );
}

/** One bar: its pieces one on the other when they make a whole, else side by side. */
function Stack({
  bar,
  series,
  stacked,
  thick,
  x,
  y,
}: {
  bar: Bar;
  series: Series[];
  stacked: boolean;
  thick: number;
  x: number;
  y(v: number): number;
}): ReactNode {
  if (!stacked) {
    const each = thick / series.length;
    return bar.parts.map((v, i) =>
      v ? (
        <path
          key={i}
          fill={stroke(series[i]!)}
          d={pillar(x - thick / 2 + i * each, Math.max(each - 1, 1), y(0), y(v), true)}
        />
      ) : null,
    );
  }
  // What is below nothing goes down from it, and does not mix with what goes up.
  const ends = { up: 0, down: 0 };
  const last = {
    up: bar.parts.findLastIndex((v) => (v ?? 0) > 0),
    down: bar.parts.findLastIndex((v) => (v ?? 0) < 0),
  };
  return bar.parts.map((v, i) => {
    if (!v) return null;
    const way = v > 0 ? 'up' : 'down';
    const from = ends[way];
    ends[way] += v;
    const gap = from !== 0 ? (v > 0 ? 2 : -2) : 0;
    return (
      <path
        key={i}
        fill={stroke(series[i]!)}
        d={pillar(x - thick / 2, thick, y(from) - gap, y(ends[way]), last[way] === i)}
      />
    );
  });
}
/** Flat where it begins, round where it ends. */
function pillar(x: number, w: number, from: number, to: number, round: boolean): string {
  const h = Math.abs(to - from);
  // Next to nothing is still something.
  const end = h < 1 ? from + (to <= from ? -1 : 1) : to;
  const r = round ? Math.min(4, w / 2, Math.abs(end - from)) : 0;
  const way = end <= from ? 1 : -1;
  return `M${x} ${from}V${end + r * way}q0 ${-r * way} ${r} ${-r * way}h${w - 2 * r}q${r} 0 ${r} ${r * way}V${from}z`;
}

/** One number, and what it counts. */
export const Figure = ({
  value,
  note,
  onOpen,
  name,
}: {
  value: string;
  note?: ReactNode;
  name: string;
  onOpen?: (() => void) | undefined;
}) => (
  <div className="vw-fig">
    {onOpen ? (
      <button type="button" aria-label={`${name} : ${value}`} onClick={onOpen}>
        {value}
      </button>
    ) : (
      <strong>{value}</strong>
    )}
    {note && <p>{note}</p>}
  </div>
);
