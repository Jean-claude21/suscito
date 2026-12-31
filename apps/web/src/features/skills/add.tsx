import { bare, Button, Field, FormError, Icon, Seg, tell } from '@kete/ui';
import { type DragEvent, useRef, useState } from 'react';
import { call, useCompany, useDo } from '../../shared/api.ts';
import { Editing } from '../../shared/editing.tsx';
import { t } from '../../i18n/index.ts';
import {
  give,
  type Holder,
  type ReadSkill,
  readLink,
  sendToRead,
  type Several,
  useSkills,
} from './api.ts';
import { Came, type Draft, Holders, SkillFields } from './fields.tsx';
import { asOne, fromDrop, fromInput, type Picked } from './folder.ts';

type Way = 'write' | 'say' | 'bring' | 'here';
type From = { sent: { name: string; bytes: Blob } } | { link: string };

/** A skill for an agent or a team: written here, brought from elsewhere, or already in the company. */
export function AddSkill({
  to,
  held,
  onOpen,
  onClose,
}: {
  to: Holder;
  held: string[];
  /** One of the company is looked at. */
  onOpen(id: string): void;
  onClose(): void;
}) {
  const { path, me } = useCompany();
  const { data: skills } = useSkills();
  const others = (skills ?? []).filter((s) => !held.includes(s.id) && !s.everyone);
  const [way, setWay] = useState<Way>('write');
  const [said, setSaid] = useState('');
  const [draft, setDraft] = useState<Draft>({ name: '', about: '', text: '' });
  const [came, setCame] = useState<(ReadSkill & { origin: string | null }) | null>(null);
  const [holders, setHolders] = useState<Holder[]>([to]);
  const save = useDo<void>(
    async () => {
      const [first, ...rest] = holders;
      const { id } = await call<{ id: string }>('POST', `${path}/skills`, {
        ...draft,
        to: first,
        ...(came && { origin: came.origin, documents: came.documents.map((d) => d.id) }),
      });
      for (const h of rest) await give(path, id, h, true);
    },
    { then: ['skills', 'work'], quiet: true },
  );
  /** Written from a sentence: read again as if it came from elsewhere. */
  const [told, setTold] = useState(false);
  const read = !!came || told;
  const writing = way === 'write' || read;
  const again = () => {
    setCame(null);
    setTold(false);
    setDraft({ name: '', about: '', text: '' });
  };
  return (
    <Editing
      wide
      may
      title={t(read ? 'skill_reread' : 'add_skill')}
      action={t('skill_add')}
      idle={!writing}
      ready={holders.length > 0}
      onClose={onClose}
      onSave={() => save.mutateAsync()}
      {...(read && {
        end: (
          <Button kind="gh" className="end" onClick={again}>
            {t(told ? 'skill_say_again' : 'skill_other')}
          </Button>
        ),
      })}
    >
      {!read && (
        <Seg<Way>
          name={t('skill_ways')}
          value={way}
          onChange={setWay}
          options={[
            ['write', t('skill_write')],
            ...(me.sorts ? [['say', t('skill_say')] as [Way, string]] : []),
            ['bring', t('skill_bring')],
            ...(others.length ? [['here', t('skill_here')] as [Way, string]] : []),
          ]}
        />
      )}
      {writing && (
        <>
          {read && <p className="tx">{t('skill_reread_tip')}</p>}
          <SkillFields value={draft} onChange={setDraft} />
          {came && (
            <Came
              documents={came.documents}
              onLeave={(id) =>
                setCame({ ...came, documents: came.documents.filter((d) => d.id !== id) })
              }
            />
          )}
          <Holders value={holders} onChange={setHolders} />
        </>
      )}
      {!writing && way === 'say' && (
        <Say
          said={said}
          onSay={setSaid}
          onDraft={(next) => {
            setDraft(next);
            setTold(true);
          }}
        />
      )}
      {!writing && way === 'bring' && (
        <Bring
          onRead={(read, origin) => {
            setDraft({ name: read.name, about: read.about, text: read.text });
            setCame({ ...read, origin });
          }}
        />
      )}
      {!writing && way === 'here' && (
        <div className="sk-here">
          {others.map((s) => (
            <div key={s.id}>
              <button type="button" className="line" onClick={() => onOpen(s.id)}>
                <Icon name="spark" />
                <span>
                  <b>{s.name}</b>
                  <i>{s.about || bare(s.start)}</i>
                </span>
              </button>
              <Give skill={s.id} name={s.name} to={to} onDone={onClose} />
            </div>
          ))}
        </div>
      )}
    </Editing>
  );
}

/** One says what must be known in a sentence. What is written of it is read before it is given. */
function Say({
  said,
  onSay,
  onDraft,
}: {
  said: string;
  onSay(said: string): void;
  onDraft(draft: Draft): void;
}) {
  const write = useDo<void, Draft>(
    (path) => call('POST', `${path}/drafts`, { what: 'skill', said }),
    { quiet: true },
  );
  const short = said.trim().length < 3;
  return (
    <>
      <Field label={t('skill_say_what')} help={t('skill_say_tip')}>
        <textarea
          className="inp"
          rows={3}
          maxLength={2000}
          placeholder={t('skill_say_ex')}
          value={said}
          disabled={write.isPending}
          onChange={(e) => onSay(e.target.value)}
        />
      </Field>
      <FormError error={write.error} />
      <div className="row">
        <Button
          kind="pri"
          busy={write.isPending}
          disabled={short}
          onClick={() => write.mutate(undefined, { onSuccess: onDraft })}
        >
          {t(write.isPending ? 'drafting' : 'draft_it')}
        </Button>
      </div>
    </>
  );
}

function Give({
  skill,
  name,
  to,
  onDone,
}: {
  skill: string;
  name: string;
  to: Holder;
  onDone(): void;
}) {
  const give_ = useDo<void>((path) => give(path, skill, to, true), { then: ['work'] });
  return (
    <Button
      busy={give_.isPending}
      aria-label={t('give_named', { name })}
      onClick={() =>
        give_.mutate(undefined, {
          onSuccess: () => {
            tell(t('saved'));
            onDone();
          },
        })
      }
    >
      {t('give')}
    </Button>
  );
}

/** A file, a folder or a link, read by the server. */
function Bring({ onRead }: { onRead(read: ReadSkill, origin: string | null): void }) {
  const { path } = useCompany();
  const [link, setLink] = useState('');
  const [over, setOver] = useState(false);
  const [choice, choose] = useState<(Several & { from: From }) | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const read = useDo<{ from: From; where?: string }, ReadSkill | Several>(
    (_, { from, where }) =>
      'link' in from ? readLink(path, from.link, where) : sendToRead(path, from.sent, where),
    { quiet: true },
  );
  const [problem, setProblem] = useState<unknown>(null);
  const take = async (what: () => Promise<From>, where?: string) => {
    setProblem(null);
    try {
      const from = await what();
      const found = await read.mutateAsync({ from, ...(where !== undefined && { where }) });
      if ('several' in found) choose({ ...found, from });
      else onRead(found, 'link' in from ? from.link : null);
    } catch (error) {
      setProblem(error);
    }
  };
  const picked = (list: Promise<Picked[]> | Picked[]) =>
    void take(async () => ({ sent: await asOne(await list) }));
  const go = () => link.trim() && void take(async () => ({ link: link.trim() }));
  const drag = (on: boolean) => (e: DragEvent) => {
    e.preventDefault();
    setOver(on);
  };
  if (choice)
    return (
      <div className="sk-here">
        <p>{t('skill_several', { n: choice.several.length })}</p>
        {choice.several.map((s) => (
          <button
            key={s.path}
            type="button"
            className="line"
            disabled={read.isPending}
            onClick={() => void take(async () => choice.from, s.path)}
          >
            <Icon name="spark" />
            <span>
              <b>{s.name}</b>
              <i>{s.about || s.path}</i>
            </span>
          </button>
        ))}
        <FormError error={problem} />
      </div>
    );
  return (
    <>
      <div
        className={`sk-drop ${over ? 'over' : ''}`}
        onDragOver={drag(true)}
        onDragLeave={drag(false)}
        onDrop={(e) => {
          drag(false)(e);
          picked(fromDrop(e.dataTransfer.items));
        }}
      >
        <b>{t('skill_drop')}</b>
        <p className="tx">{t('skill_drop_tip')}</p>
        <div className="row">
          <Button icon="file" disabled={read.isPending} onClick={() => file.current!.click()}>
            {t('choose_file')}
          </Button>
          <Button icon="folder" disabled={read.isPending} onClick={() => folder.current!.click()}>
            {t('choose_folder')}
          </Button>
        </div>
      </div>
      <Field label={t('skill_link')} help={t('skill_link_tip')}>
        <span className="sk-link">
          <input
            className="inp"
            type="url"
            inputMode="url"
            placeholder="https://"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              go();
            }}
          />
          <Button busy={read.isPending} disabled={!link.trim()} onClick={go}>
            {t('skill_read')}
          </Button>
        </span>
      </Field>
      <FormError error={problem} />
      <input
        ref={file}
        type="file"
        hidden
        accept=".md,.markdown,.txt,.zip"
        aria-label={t('choose_file')}
        onChange={(e) => {
          if (e.target.files?.length) picked(fromInput(e.target.files));
          e.target.value = '';
        }}
      />
      <input
        ref={folder}
        type="file"
        hidden
        aria-label={t('choose_folder')}
        {...{ webkitdirectory: '' }}
        onChange={(e) => {
          if (e.target.files?.length) picked(fromInput(e.target.files));
          e.target.value = '';
        }}
      />
    </>
  );
}
