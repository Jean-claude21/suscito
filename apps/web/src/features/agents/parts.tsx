import { FileTiles, Icon, IconButton, Markdown, Part, Dialog, Sure, tell } from '@kete/ui';
import type { AgentDefinition } from '@kete/work';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useRef, useState } from 'react';
import {
  type AttributionJ,
  call,
  cardOf,
  type CaseJ,
  client,
  useCases,
  useCompany,
  useDo,
  useFiles,
  useFilesOn,
  useRequests,
  useSend,
} from '../../shared/api.ts';
import { t, when } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { useTalkAs } from '../../shared/talks.tsx';
import { SkillForm } from './forms.tsx';

/** What an agent and a team both show. On a page of its own, a part is larger. */
type Shown = { page?: boolean };
const level = ({ page }: Shown) => (page ? 'h2' : 'h3') as 'h2' | 'h3';

/** What is being done, and what waits for someone. Nothing when all is quiet. */
export function Now({
  agents,
  talk,
  ...as
}: Shown & {
  agents: string[];
  /** The conversation on the screen: it already says what happens in it. */
  talk?: string | undefined;
}) {
  const { id: company } = useCompany();
  const { who } = useTeam();
  const { data: requests } = useRequests();
  const cases = useCases(undefined, agents);
  const asked = (requests ?? []).filter((r) => r.agent && agents.includes(r.agent));
  const moving = (cases.data?.pages[0] ?? []).filter(
    (c) => c.working > 0 && c.id !== talk && !asked.some((r) => r.case === c.id),
  );
  if (!asked.length && !moving.length) return null;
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
          <CaseLine key={c.id} of={c} note={<i className="m-work">{t('mood_work')}</i>} />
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

/** What was given to it for good. What comes with its teams is shown too, and changed there. */
export function Documents({
  place,
  inherited = [],
  help,
  ...as
}: Shown & { place: string; inherited?: { id: string; name: string }[]; help: string }) {
  const { path, mayManage } = useCompany();
  const { id: company } = useCompany();
  const places = [place, ...inherited.map((i) => `team:${i.id}`)];
  const { data: files } = useFilesOn(places);
  const send = useSend(place);
  const picked = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(0);
  const [over, setOver] = useState(false);
  const [removing, remove] = useState<{ id: string; name: string } | null>(null);
  const gone = useDo<string>((at, id) => call('DELETE', `${at}/files/${id}?on=${place}`), {
    then: ['files'],
  });
  async function take(list: Iterable<File>) {
    const given = [...list];
    setSending((n) => n + given.length);
    // One after the other: their order is kept, and one refused does not stop the rest.
    for (const file of given) {
      await send(file).catch(tell);
      setSending((n) => n - 1);
    }
    void client.invalidateQueries({ queryKey: [company, 'files'] });
  }
  const from = new Map(
    (files ?? []).flatMap((f) => {
      const team = inherited.find((i) => f.on.some((p) => p.kind === 'team' && p.id === i.id));
      return team && !f.on.some((p) => `${p.kind}:${p.id}` === place) ? [[f.id, team.name]] : [];
    }),
  );
  const drops = mayManage && {
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: (e: React.DragEvent) =>
      e.currentTarget.contains(e.relatedTarget as Node | null) || setOver(false),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(false);
      void take(e.dataTransfer.files);
    },
  };
  return (
    <div className={`drops ${over ? 'over' : ''}`} {...(drops || {})}>
      <Part
        title={t('reference')}
        count={files?.length}
        level={level(as)}
        action={
          mayManage && (
            <IconButton
              small
              icon="plus"
              name={t('add_document')}
              onClick={() => picked.current?.click()}
            />
          )
        }
      >
        {!!files?.length && (
          <FileTiles
            files={files.map((f) => cardOf(path, f))}
            large={!!as.page}
            first={as.page ? 12 : 6}
            note={(f) => from.get(f.id)}
            act={(f) =>
              mayManage &&
              !from.has(f.id) && (
                <IconButton
                  small
                  icon="x"
                  name={t('remove_named', { name: f.name })}
                  onClick={() => remove(f)}
                />
              )
            }
          />
        )}
        {files && !files.length && !sending && <p className="tx">{help}</p>}
        {sending > 0 && (
          <p className="tx" role="status">
            {t('sending_files', { n: sending })}
          </p>
        )}
        <input
          ref={picked}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            void take(e.target.files ?? []);
            e.target.value = '';
          }}
        />
      </Part>
      {removing && (
        <Sure
          title={t('remove_named_sure', { name: removing.name })}
          text={t('remove_document_tip')}
          action={t('remove')}
          onClose={() => remove(null)}
          onYes={() => gone.mutate(removing.id, { onSuccess: () => remove(null) })}
        />
      )}
    </div>
  );
}

type Skill = AgentDefinition['skills'][number];
/** The first words of a text, its marks aside. */
const firstWords = (text: string) =>
  text
    .split('\n')
    .filter((l) => !l.startsWith('#'))
    .map((l) => l.replace(/^[#>*\-\s]+/, '').replace(/[*`_]/g, ''))
    .find(Boolean) ?? '';

/** What it knows how to do. One opens to be read, and to be written by who manages. */
export function Skills({
  skills,
  inherited = [],
  help,
  onSave,
  may,
  ...as
}: Shown & {
  /** Write them. Who manages may, when nothing is said. */
  may?: boolean;
  skills: Skill[];
  inherited?: { id: string; name: string; skills: Skill[] }[];
  help: string;
  onSave(next: Skill[]): Promise<unknown>;
}) {
  const { mayManage: manages } = useCompany();
  const mayManage = may ?? manages;
  const [open, setOpen] = useState<number | null>(null);
  const [read, setRead] = useState<Skill | null>(null);
  const total = skills.length + inherited.reduce((n, i) => n + i.skills.length, 0);
  const line = (s: Skill, key: string, onClick: () => void, from?: string) => (
    <button key={key} type="button" className="line" onClick={onClick}>
      <Icon name="spark" />
      <span>
        <b>{s.name}</b>
        <i>{from ? t('from_team', { name: from }) : firstWords(s.text)}</i>
      </span>
    </button>
  );
  return (
    <Part
      title={t('skills')}
      count={total}
      level={level(as)}
      action={
        mayManage && (
          <IconButton
            small
            icon="plus"
            name={t('add_skill')}
            onClick={() => setOpen(skills.length)}
          />
        )
      }
    >
      {total ? (
        <div className="lines">
          {skills.map((s, i) => line(s, `${i}`, () => (mayManage ? setOpen(i) : setRead(s))))}
          {inherited.flatMap((from) =>
            from.skills.map((s, i) => line(s, `${from.id}${i}`, () => setRead(s), from.name)),
          )}
        </div>
      ) : (
        <p className="tx">{help}</p>
      )}
      {open !== null && (
        <SkillForm
          may={mayManage}
          skill={skills[open]}
          onClose={() => setOpen(null)}
          onSave={(s) =>
            onSave(
              open < skills.length ? skills.map((o, i) => (i === open ? s : o)) : [...skills, s],
            )
          }
          onRemove={
            open < skills.length ? () => onSave(skills.filter((_, i) => i !== open)) : undefined
          }
        />
      )}
      {read && (
        <Dialog wide title={read.name} onClose={() => setRead(null)}>
          <Markdown text={read.text || t('nothing_yet')} />
        </Dialog>
      )}
    </Part>
  );
}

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
