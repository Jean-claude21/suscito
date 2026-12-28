import { Button, Icon } from '@kete/ui';
import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type TeamJ, useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { ProjectBand } from '../projects/index.ts';
import { TeamForm } from '../teams/index.ts';
import { CARD, draw, type Gift, giftsOf } from './drawing.ts';
import { TeamPanel } from './team-panel.tsx';

/** What the teams give one another, as their attributions say it. */
export function useGifts(): Gift[] {
  const { teams, work } = useTeam();
  return useMemo(
    () =>
      giftsOf(
        (work?.attributions ?? [])
          .filter((a) => a.enabled)
          .map((a) => ({
            team: a.team,
            wakes: a.definition.wake.facts,
            gives: a.definition.result.fact,
          })),
        teams,
      ),
    [teams, work],
  );
}

/** Who depends on whom, and what passes between them. */
export function Who({ gifts: showing }: { gifts: boolean }) {
  const { mayManage } = useCompany();
  const { teams, work } = useTeam();
  const [picked, pick] = useState<string | null>(null);
  const [project, look] = useState<string | null>(null);
  const [making, make] = useState(false);
  const gifts = useGifts();
  const open = teams.find((g) => g.id === picked);
  const seen = work!.projects.find((p) => p.id === project)?.definition.members;
  const concerned = (g: TeamJ) =>
    !seen || g.definition.members.some((m) => seen.some((o) => o.id === m.id));
  const drawing = useMemo(() => draw(teams, showing ? gifts : []), [teams, gifts, showing]);
  return (
    <div className={`sg ${open ? 'has' : ''}`}>
      <div className="org">
        {teams.length ? (
          <>
            <p className="org-tip">
              {t(drawing.shape === 'tree' ? 'org_tree' : 'org_circle')}
              {gifts.length > 0 && showing && ` ${t('org_gifts')}`}
            </p>
            <Sheet width={drawing.width} height={drawing.height}>
              <svg className="ws" width={drawing.width} height={drawing.height} aria-hidden="true">
                <Tips />
                {drawing.branches.map((d) => (
                  <path key={d} className="w" d={d} />
                ))}
                {drawing.flows.map((f) => (
                  <path
                    key={`${f.from}>${f.to}`}
                    className={`w flow ${picked === f.from || picked === f.to ? 'lit' : ''}`}
                    d={f.d}
                    markerEnd={`url(#${picked === f.from || picked === f.to ? 'org-lit' : 'org-tip'})`}
                  />
                ))}
              </svg>
              {teams.map((g) => {
                const at = drawing.places.get(g.id)!;
                return (
                  <TeamCard
                    key={g.id}
                    team={g}
                    x={at.x}
                    y={at.y}
                    on={g.id === picked}
                    off={!concerned(g)}
                    onPick={() => pick(g.id === picked ? null : g.id)}
                  />
                );
              })}
              {drawing.flows.map((f) => (
                <span
                  key={`${f.from}>${f.to}`}
                  className={`fact ${open && picked !== f.from && picked !== f.to ? 'off' : ''}`}
                  style={{ left: f.x, top: f.y }}
                >
                  <Given what={f.what} />
                </span>
              ))}
            </Sheet>
            <TeamList gifts={gifts} onPick={pick} />
          </>
        ) : (
          <div className="empty big">
            <h2>{t('org_empty')}</h2>
            <p>{t('org_empty_tip')}</p>
            {mayManage && (
              <Button kind="pri" icon="plus" onClick={() => make(true)}>
                {t('new_team')}
              </Button>
            )}
          </div>
        )}
        <ProjectBand picked={project} onPick={(id) => look(id === project ? null : id)} />
      </div>
      {open && <TeamPanel key={open.id} team={open} gifts={gifts} onClose={() => pick(null)} />}
      {making && <TeamForm onClose={() => make(false)} />}
    </div>
  );
}

const Tips = () => (
  <defs>
    {['org-tip', 'org-lit'].map((id) => (
      <marker
        key={id}
        id={id}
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
    ))}
  </defs>
);

/** What passes, by its name; the others are counted. */
export function Given({ what }: { what: string[] }) {
  const { factName } = useTeam();
  const names = what.map(factName);
  return (
    <span title={names.join(', ')}>
      {names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0]}
    </span>
  );
}

/** The drawing, made smaller when the screen is, but never so small that it is not read. */
function Sheet({
  width,
  height,
  children,
}: {
  width: number;
  height: number;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(width);
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([e]) => setRoom(e!.contentRect.width));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const zoom = Math.max(0.72, Math.min(1, room / width));
  return (
    <div className="org-sheet" ref={box} tabIndex={0} role="region" aria-label={t('org_label')}>
      <div className="org-in" style={{ width, height, zoom }}>
        {children}
      </div>
    </div>
  );
}

const ROLES = 3;
function TeamCard({
  team,
  x,
  y,
  on,
  off,
  onPick,
}: {
  team: TeamJ;
  x: number;
  y: number;
  on: boolean;
  off: boolean;
  onPick(): void;
}) {
  const { who, all, isIn } = useTeam();
  const { name, lead, roles } = team.definition;
  const leader = who(lead);
  const room = leader ? ROLES - 1 : ROLES;
  const members = all.filter((w) => isIn(team, w.id));
  return (
    <button
      type="button"
      className={`org-c ${on ? 'on' : ''} ${off ? 'off' : ''}`}
      style={{ left: x, top: y, width: CARD.width, height: CARD.height }}
      aria-pressed={on}
      onClick={onPick}
    >
      <b>{name}</b>
      {leader && (
        <span>
          <Face who={leader} size={18} />
          <span>{t('led_by_short', { name: leader.name })}</span>
        </span>
      )}
      {roles.slice(0, roles.length > room ? room - 1 || 1 : room).map((r) => (
        <span key={r.id} className="tx">
          <Face who={who(r.who)} size={18} />
          <span>{r.name}</span>
        </span>
      ))}
      {roles.length > room && (
        <span className="tx">{t('n_more_roles', { n: roles.length - (room - 1 || 1) })}</span>
      )}
      {!roles.length && (
        <span className="org-f">
          {members.slice(0, 7).map((w) => (
            <Face key={w.id} who={w} size={22} />
          ))}
          {!members.length && t('no_member')}
        </span>
      )}
    </button>
  );
}

/** On a phone, the same structure is a list. */
function TeamList({ gifts, onPick }: { gifts: Gift[]; onPick(id: string): void }) {
  const { teams, who } = useTeam();
  const known = new Set(teams.map((g) => g.id));
  const nameOf = (id: string) => teams.find((g) => g.id === id)!.definition.name;
  const rows = (under: string | null, depth: number): ReactNode[] =>
    teams
      .filter((g) => (g.parent && known.has(g.parent) ? g.parent : null) === under)
      .flatMap((g) => {
        const leader = who(g.definition.lead);
        return [
          <button
            key={g.id}
            type="button"
            className="line"
            style={{ paddingLeft: depth * 22 }}
            onClick={() => onPick(g.id)}
          >
            <Icon name={depth ? 'right' : 'users'} />
            <span>
              <b>{g.definition.name}</b>
              {leader && <i>{t('led_by', { name: leader.name })}</i>}
            </span>
          </button>,
          ...rows(g.id, depth + 1),
        ];
      });
  return (
    <div className="org-list">
      {rows(null, 0)}
      {gifts.length > 0 && <h3>{t('what_passes')}</h3>}
      {gifts.map((g) => (
        <p key={`${g.from}>${g.to}`}>
          {nameOf(g.from)} <Icon name="arrow" size={13} /> {nameOf(g.to)}
          <span className="fact">
            <Given what={g.what} />
          </span>
        </p>
      ))}
    </div>
  );
}
