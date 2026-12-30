import { Icon } from '@kete/ui';
import type { Attribution } from '@kete/work';
import { movesFor, writesFor } from '@kete/work/path';
import { Link } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { type AttributionJ, useCompany, useRequests } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { AUTO, Face, moodText, type Team } from '../../shared/team.tsx';
import { startIcon, useWakes } from './start.tsx';
import { useConditions } from './told.ts';
import { after, BOX, type Doubt, layout, type Node } from './layout.ts';

const reached = (list: AttributionJ[], a: AttributionJ, by: typeof writesFor) =>
  list
    .filter((b) => b !== a && by(a.definition as Attribution, b.definition as Attribution))
    .map((b) => b.id);

export const nodesOf = (list: AttributionJ[]): Node[] =>
  list.map((a) => ({
    id: a.id,
    through: reached(list, a, writesFor),
    moves: reached(list, a, movesFor),
    holder: a.definition.holder.id,
    wakes: a.definition.wake.facts,
    gives: a.definition.result.fact,
  }));

/** Where it stands: with its team, or with whoever holds it when it has none. */
const laneOf = (a: AttributionJ) => a.team ?? a.definition.holder.id;

/** One lane per team, time flows down, the wires are computed. */
export function Canvas({
  team,
  list,
  path,
  found = [],
  fit,
}: {
  team: Team;
  list: AttributionJ[];
  path?: { id: string; from: string | null }[] | undefined;
  found?: Doubt[];
  fit?: boolean;
}) {
  const { id: company } = useCompany();
  const { data: requests } = useRequests();
  const wakesOf = useWakes(team.factName);
  const conditions = useConditions();
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 1000, height: 700 });
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([e]) => {
      const { width, height } = e!.contentRect;
      setSize({ width, height });
    });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);

  const used = new Set(list.map(laneOf));
  const groups = team.teams.filter((g) => used.has(g.id));
  const holders = team.all.filter((w) => used.has(w.id));
  const nodes = nodesOf(list);
  const placed = nodes.map((n, i) => ({ ...n, holder: laneOf(list[i]!) }));
  // Steps that nobody holds and that belong to no team stand together.
  const alone = used.has(AUTO.id);
  const lanes = [...groups, ...holders, ...(alone ? [AUTO] : [])].map((l) => l.id);
  let g = layout(placed, lanes, size.width - 4);
  const zoom = fit ? Math.min(1, Math.max(0.45, (size.height - 90) / (g.height + 60), 0)) : 1;
  if (zoom < 1) g = layout(placed, lanes, (size.width - 4) / zoom);
  const lit = (from: string, to: string) => path?.some((s) => s.id === to && s.from === from);

  return (
    <div className="sv" ref={box} tabIndex={0} role="region" aria-label={t('diagram_label')}>
      <div className="canvas" style={{ width: g.width, zoom }}>
        <div className="heads">
          {groups.map(({ id, definition: d }) => (
            <Link
              key={id}
              className="hd"
              style={{ width: g.lane }}
              to="/c/$company/teams/$team"
              params={{ company, team: id }}
              search={{ show: 'about' }}
            >
              <span>
                <b>{d.name}</b>
                <i>{t('n_attributions', { n: list.filter((a) => a.team === id).length })}</i>
              </span>
            </Link>
          ))}
          {holders.map((w) => (
            <Link
              key={w.id}
              className="hd"
              style={{ width: g.lane }}
              to={w.kind === 'agent' ? '/c/$company/agents/$agent' : '/c/$company/today'}
              params={{ company, agent: w.id }}
            >
              <Face who={w} size={38} />
              <span>
                <b>{w.name.split(' ')[0]}</b>
                <i>{moodText(w)}</i>
              </span>
            </Link>
          ))}
          {alone && (
            <div className="hd" style={{ width: g.lane }}>
              <Face who={AUTO} size={38} />
              <span>
                <b>{AUTO.name}</b>
              </span>
            </div>
          )}
        </div>
        <div className={`lanes ${path ? 'dim' : ''}`} style={{ height: g.height }}>
          {lanes.map((id, i) => (
            <div
              key={id}
              className={`lane ${i % 2 ? 'odd' : ''}`}
              style={{ left: i * g.lane, width: g.lane }}
            />
          ))}
          <svg className="ws" width={g.width} height={g.height} aria-hidden="true">
            <defs>
              <marker
                id="tip"
                viewBox="0 0 8 8"
                refX="6.5"
                refY="4"
                markerWidth="7"
                markerHeight="7"
                orient="auto"
                markerUnits="userSpaceOnUse"
              >
                <path d="M1 1l5.5 3L1 7z" fill="context-stroke" />
              </marker>
            </defs>
            {g.wires.map((w) => (
              <path
                key={`${w.from}>${w.to}`}
                className={`w ${lit(w.from, w.to) ? 'lit' : ''}`}
                d={w.d}
                markerEnd="url(#tip)"
              />
            ))}
          </svg>
          {list.map((a) => {
            const p = g.places.get(a.id)!;
            const step = path?.findIndex((s) => s.id === a.id) ?? -1;
            const off = (path && step < 0) || !a.enabled ? 'off' : '';
            const doubt = found.find((d) => d.id === a.id);
            const waits = requests?.some((r) => r.attribution === a.definition.name);
            return (
              <div key={a.id}>
                <Link
                  className={`bx ${off} ${a.definition.does ? 'itself' : ''}`}
                  style={{ left: p.x - g.box / 2, top: p.y, width: g.box, height: BOX.height }}
                  to="/c/$company/diagram/$attribution"
                  params={{ company, attribution: a.id }}
                >
                  <span className={`wk ${doubt ? 'warn' : ''}`}>
                    <Icon
                      name={
                        doubt
                          ? 'alert'
                          : a.definition.wake.start
                            ? startIcon(a.definition.wake.start)
                            : a.definition.wake.facts.includes('message')
                              ? 'mail'
                              : 'arrow'
                      }
                      size={13}
                    />
                    <i>{wakesOf(a.definition.wake).join(', ')}</i>
                  </span>
                  <b>{a.definition.name}</b>
                  {conditions(a.definition as Attribution).length > 0 && (
                    <span
                      className="cnd"
                      title={conditions(a.definition as Attribution).join(', ')}
                    >
                      <Icon name={a.definition.wake.after ? 'clock' : 'swap'} size={12} />
                      <i>{conditions(a.definition as Attribution).join(', ')}</i>
                    </span>
                  )}
                  {a.team && !conditions(a.definition as Attribution).length && (
                    <span className="held">
                      <Face who={team.holding(a.definition.holder.id)} size={16} />
                      <i>{team.holding(a.definition.holder.id)?.name}</i>
                    </span>
                  )}
                  {step >= 0 ? (
                    <em className="nb">{step + 1}</em>
                  ) : (
                    waits && (
                      <em
                        className="dt"
                        role="img"
                        aria-label={t('waits_for_someone')}
                        title={t('waits_for_someone')}
                      />
                    )
                  )}
                </Link>
                <span
                  className={`fx ${off} ${
                    after(
                      nodes,
                      nodes.find((n) => n.id === a.id)!,
                    ).length
                      ? ''
                      : 'fin'
                  }`}
                  style={{ left: p.x, top: p.y + BOX.height - 3, maxWidth: g.box - 4 }}
                >
                  <i>{team.factName(a.definition.result.fact)}</i>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
