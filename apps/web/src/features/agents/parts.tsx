import { FileTiles, Icon, Part } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import {
  type AttributionJ,
  cardOf,
  type CaseJ,
  useCases,
  useCompany,
  useFiles,
  useRequests,
} from '../../shared/api.ts';
import { t, when } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { useTalkAs } from '../../shared/talks.tsx';

/** What an agent and a team both show. On a page of its own, a part is larger. */
type Shown = { page?: boolean };
const level = ({ page }: Shown) => (page ? 'h2' : 'h3') as 'h2' | 'h3';

/** What is being done, and what waits for someone. Nothing when all is quiet. */
export function Now({
  agents,
  talk,
  quiet,
  ...as
}: Shown & {
  /** Said when nothing moves. Otherwise the part is not there. */
  quiet?: string;
  agents: string[];
  /** The conversation on the screen: it already says what happens in it. */
  talk?: string | undefined;
}) {
  const { id: company } = useCompany();
  const { who, work } = useTeam();
  const { data: requests } = useRequests();
  // At the limit of the month, what has not begun does not move.
  const held = agents.length > 0 && agents.every((a) => work?.capped.includes(a));
  const cases = useCases(undefined, agents);
  const asked = (requests ?? []).filter((r) => r.agent && agents.includes(r.agent));
  const moving = (cases.data?.pages[0] ?? []).filter(
    (c) => c.working > 0 && c.id !== talk && !asked.some((r) => r.case === c.id),
  );
  if (!asked.length && !moving.length)
    return quiet ? (
      <Part title={t('right_now')} level={level(as)}>
        <p className="tx">{quiet}</p>
      </Part>
    ) : null;
  return (
    <Part title={t('right_now')} level={level(as)}>
      <div className="lines">
        {asked.map((r) => (
          <Link
            key={r.id}
            className="line"
            to="/c/$company/requests/$request"
            params={{ company, request: r.id }}
          >
            <Icon name="flag" />
            <span>
              <b>{r.caseTitle || t('a_conversation')}</b>
              <i className="m-wait">
                {t('waits_for', { name: who(r.person)?.name ?? t('someone_gone') })}
              </i>
            </span>
          </Link>
        ))}
        {moving.map((c) => (
          <CaseLine
            key={c.id}
            of={c}
            note={
              held && !c.running ? (
                <i className="m-wait">{t('run_capped')}</i>
              ) : (
                <i className="m-work">{t('mood_work')}</i>
              )
            }
          />
        ))}
      </div>
    </Part>
  );
}

/** One conversation or case. Of an agent whose page is open, a conversation opens there. */
const CaseLine = ({ of: c, note, here }: { of: CaseJ; note: ReactNode; here?: boolean }) => {
  const { id: company } = useCompany();
  const { name } = useTalkAs()(c);
  const inside = (
    <>
      <Icon name={c.kind === 'talk' ? 'chat' : 'folder'} />
      <span>
        <b>{c.kind === 'talk' ? name : c.title}</b>
        {note}
      </span>
    </>
  );
  if (here && c.agent)
    return (
      <Link
        className="line"
        to="/c/$company/agents/$agent"
        params={{ company, agent: c.agent }}
        search={{ talk: c.id }}
        activeProps={{ className: 'on' }}
      >
        {inside}
      </Link>
    );
  return c.kind === 'talk' ? (
    <Link className="line" to="/c/$company/talks/$talk" params={{ company, talk: c.id }}>
      {inside}
    </Link>
  ) : (
    <Link className="line" to="/c/$company/cases/$case" params={{ company, case: c.id }}>
      {inside}
    </Link>
  );
};

/** One thing to answer for, and what it gives to the others. */
export function AttributionLine({ of: a }: { of: AttributionJ }) {
  const { id: company } = useCompany();
  const { factName } = useTeam();
  return (
    <Link
      className="line"
      to="/c/$company/diagram/$attribution"
      params={{ company, attribution: a.id }}
    >
      <Icon name="map" />
      <span>
        <b>{a.definition.name}</b>
        <i>
          {t('gives', { what: factName(a.definition.result.fact) })}
          {!a.enabled && `, ${t('paused').toLowerCase()}`}
        </i>
      </span>
    </Link>
  );
}

/** What they answer for. */
export function Held({
  of: held,
  action,
  ...as
}: Shown & { of: AttributionJ[]; action?: ReactNode }) {
  if (!held.length && as.page && !action) return null;
  return (
    <Part title={t('attributions')} count={held.length} level={level(as)} action={action}>
      {held.length ? (
        <div className="lines">
          {held.map((a) => (
            <AttributionLine key={a.id} of={a} />
          ))}
        </div>
      ) : (
        <p className="tx">{t('no_attribution')}</p>
      )}
    </Part>
  );
}

/** The documents they wrote, wherever it was. */
export function Made({ agents, ...as }: Shown & { agents: string[] }) {
  const { path } = useCompany();
  const { data } = useFiles({ by: agents });
  const files = data?.pages[0];
  if (!files?.length) return null;
  const at = new Map(files.map((f) => [f.id, when(f.at)]));
  return (
    <Part title={t('made')} count={files.length} level={level(as)}>
      <FileTiles
        files={files.map((f) => cardOf(path, f))}
        large={!!as.page}
        first={as.page ? 12 : 3}
        note={(f) => at.get(f.id)}
      />
    </Part>
  );
}

/** The last conversations and cases they took part in. */
export function Lately({ agents, kind, ...as }: Shown & { agents: string[]; kind?: 'talk' }) {
  const { who } = useTeam();
  const cases = useCases(kind, agents);
  const list = cases.data?.pages[0]?.slice(0, as.page ? 8 : 5) ?? [];
  if (!list.length) return null;
  return (
    <Part title={t(kind ? 'nav_talks' : 'lately')} level={level(as)}>
      <div className="lines">
        {list.map((c) => (
          <CaseLine
            key={c.id}
            of={c}
            here={!as.page}
            note={
              <i>
                {[
                  c.by.kind === 'person' && c.kind === 'talk' ? who(c.by.id)?.name : null,
                  when(c.moved),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </i>
            }
          />
        ))}
      </div>
    </Part>
  );
}
