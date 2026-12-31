import { Button, FileTiles, Icon, PageHead, Part, Problem, Seg, linksIn } from '@kete/ui';
import type { FileGroup } from '@kete/files';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { type ReactNode, useDeferredValue, useState } from 'react';
import {
  cardOf,
  type CaseJ,
  type FoundFile,
  type Looked,
  useCompany,
  useFiles,
  useLinks,
} from '../../shared/api.ts';
import { t, when } from '../../i18n/index.ts';
import { LinkLine } from '../../shared/links.tsx';
import { useTeam } from '../../shared/team.tsx';

const GROUPS = [
  ['image', 'pictures'],
  ['document', 'documents'],
  ['table', 'tables'],
  ['media', 'sound_video'],
] as const satisfies [FileGroup, string][];
type Shown = FileGroup | 'all' | 'link';

/** All that went by in the company, sorted by what it is. */
export function Files() {
  const { all: everyone } = useTeam();
  const go = useNavigate();
  const { group = 'all' } = useSearch({ strict: false }) as { group?: Shown };
  const [text, setText] = useState('');
  const [by, setBy] = useState('');
  const q = useDeferredValue(text.trim());
  const show = (next: Shown) =>
    void go({ to: '.', search: next === 'all' ? {} : { group: next }, replace: true });
  const asked: Looked = { ...(q ? { q } : {}), ...(by ? { by: [by] } : {}) };
  const [none, setNone] = useState<Record<string, boolean>>({});
  const parts = [...GROUPS.map(([g]) => g), 'link'];
  const heard = (part: string) => (empty: boolean) =>
    setNone((now) => (now[part] === empty ? now : { ...now, [part]: empty }));
  const shown = group === 'all' ? parts : [group];
  return (
    <>
      <PageHead title={t('nav_files')} />
      <div className="sc">
        <div className="lib">
          <div className="lib-by">
            <Seg
              name={t('what_kind')}
              value={group}
              onChange={show}
              options={[
                ['all', t('all')],
                ...GROUPS.map(([g, name]): [Shown, string] => [g, t(name)]),
                ['link', t('links')],
              ]}
            />
            <span className="row">
              <input
                className="inp"
                type="search"
                aria-label={t('search_file')}
                placeholder={t('search_file')}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <select
                className="inp"
                aria-label={t('from_whom')}
                value={by}
                onChange={(e) => setBy(e.target.value)}
              >
                <option value="">{t('from_everyone')}</option>
                {everyone.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </span>
          </div>
          {GROUPS.map(
            ([g, name]) =>
              (group === 'all' || group === g) && (
                <Group
                  key={g}
                  title={t(name)}
                  asked={{ ...asked, group: g }}
                  whole={group === g}
                  onAll={() => show(g)}
                  onEmpty={heard(g)}
                />
              ),
          )}
          {(group === 'all' || group === 'link') && (
            <Links
              asked={asked}
              whole={group === 'link'}
              onAll={() => show('link')}
              onEmpty={heard('link')}
            />
          )}
          {shown.every((p) => none[p]) && (
            <p className="lead">{t(q || by ? 'nothing_found' : 'no_file')}</p>
          )}
        </div>
      </div>
    </>
  );
}

const FEW = 6;
type Block = { asked: Looked; whole: boolean; onAll(): void; onEmpty(empty: boolean): void };

function Group({ title, asked, whole, onAll, onEmpty }: Block & { title: string }) {
  const { path } = useCompany();
  const { nameOf } = useTeam();
  const found = useFiles(whole ? asked : { ...asked, limit: FEW + 1 });
  const files = found.data?.pages.flat() ?? [];
  useEmpty(found.data ? !files.length : false, onEmpty);
  if (found.error) return <Problem error={found.error} retry={() => void found.refetch()} />;
  if (!files.length) return null;
  const of = (id: string) => files.find((f) => f.id === id)!;
  return (
    <Part level="h2" title={title}>
      <FileTiles
        large
        first={whole ? files.length : FEW}
        files={files.slice(0, whole ? undefined : FEW).map((f) => cardOf(path, f))}
        note={(card) => `${nameOf(of(card.id).actor)} · ${when(of(card.id).at)}`}
        act={(card) => <Origin of={of(card.id)} small />}
        more={(card) => <Origin of={of(card.id)} />}
      />
      <More found={found} whole={whole} many={files.length > FEW} onAll={onAll} />
    </Part>
  );
}

function Links({ asked, whole, onAll, onEmpty }: Block) {
  const { nameOf } = useTeam();
  const found = useLinks(whole ? asked : { ...asked, limit: FEW + 1 });
  const links = (found.data?.pages.flat() ?? []).flatMap((m) =>
    linksIn(m.text).map((url) => ({ url, m })),
  );
  useEmpty(found.data ? !links.length : false, onEmpty);
  if (found.error) return <Problem error={found.error} retry={() => void found.refetch()} />;
  if (!links.length) return null;
  return (
    <Part level="h2" title={t('links')}>
      <div className="lines">
        {links.slice(0, whole ? undefined : FEW).map(({ url, m }) => (
          <LinkLine
            key={m.id + url}
            url={url}
            note={[nameOf(m.actor), when(m.at), m.caseTitle].filter(Boolean).join(' · ')}
            act={
              <Back
                small
                case={{ id: m.case, title: m.caseTitle, kind: m.caseKind }}
                message={m.id}
              />
            }
          />
        ))}
      </div>
      <More found={found} whole={whole} many={links.length > FEW} onAll={onAll} />
    </Part>
  );
}

/** Told once drawn: the page says it when nothing at all is found. */
function useEmpty(empty: boolean, tell: (empty: boolean) => void) {
  const [told, setTold] = useState<boolean>();
  if (told !== empty) {
    setTold(empty);
    queueMicrotask(() => tell(empty));
  }
}

function More({
  found,
  whole,
  many,
  onAll,
}: {
  found: ReturnType<typeof useFiles> | ReturnType<typeof useLinks>;
  whole: boolean;
  many: boolean;
  onAll(): void;
}) {
  if (!whole)
    return many ? (
      <button type="button" className="lnk" onClick={onAll}>
        {t('see_all')}
      </button>
    ) : null;
  return found.hasNextPage ? (
    <Button kind="gh" busy={found.isFetchingNextPage} onClick={() => void found.fetchNextPage()}>
      {t('older')}
    </Button>
  ) : null;
}

/** The way back to where a file was given: a conversation, a case, an agent or a team. */
function Origin({ of: f, small }: { of: FoundFile; small?: boolean }) {
  const { id: company } = useCompany();
  const { agents, teams } = useTeam();
  const at = (kind: string) => f.on.find((p) => p.kind === kind)?.id;
  if (f.case) return <Back small={!!small} case={f.case} message={at('message') ?? at('run')} />;
  if (f.record)
    return (
      <Link
        {...looks(small, t('see_in', { name: f.record.title }))}
        to="/c/$company/base/$model/$record"
        params={{ company, model: f.record.model, record: f.record.id }}
      >
        <Inside small={small} icon="table" text={t('see_in', { name: f.record.title })} />
      </Link>
    );
  const team = teams.find((g) => g.id === at('team'));
  const agent = agents.find((a) => a.id === at('agent'));
  if (team)
    return (
      <Link
        {...looks(small, t('see_in', { name: team.definition.name }))}
        to="/c/$company/teams/$team"
        params={{ company, team: team.id }}
        search={{ show: 'about' }}
      >
        <Inside small={small} icon="users" text={t('see_in', { name: team.definition.name })} />
      </Link>
    );
  return agent ? (
    <Link
      {...looks(small, t('see_in', { name: agent.name }))}
      to="/c/$company/agents/$agent"
      params={{ company, agent: agent.id }}
      search={{ beside: 'about' }}
    >
      <Inside small={small} icon="brain" text={t('see_in', { name: agent.name })} />
    </Link>
  ) : null;
}

const looks = (small: boolean | undefined, name: string) =>
  small ? { className: 'ib sm', 'aria-label': name, title: name } : { className: 'btn gh' };
const Inside = ({
  small,
  icon,
  text,
}: {
  small: boolean | undefined;
  icon: 'chat' | 'folder' | 'users' | 'brain' | 'table';
  text: string;
}): ReactNode => (
  <>
    <Icon name={icon} size={small ? 14 : 15} />
    {!small && <span>{text}</span>}
  </>
);

function Back({
  case: held,
  message,
  small,
}: {
  case: { id: string; title: string; kind: CaseJ['kind'] };
  message: string | undefined;
  small?: boolean;
}) {
  const { id: company } = useCompany();
  return held.kind === 'talk' ? (
    <Link
      {...looks(small, t('see_message'))}
      to="/c/$company/talks/$talk"
      params={{ company, talk: held.id }}
      search={message ? { message } : {}}
    >
      <Inside small={small} icon="chat" text={t('see_message')} />
    </Link>
  ) : (
    <Link
      {...looks(small, t('see_in', { name: held.title }))}
      to="/c/$company/cases/$case"
      params={{ company, case: held.id }}
    >
      <Inside small={small} icon="folder" text={t('see_in', { name: held.title })} />
    </Link>
  );
}
