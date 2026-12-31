import { Conversation, type Leaving, type Present } from '@kete/chat';
import { Button, Empty, Loading } from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { call, type CaseJ, useCompany, useDo, useSend } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import type { Shown } from '../../shared/pointing.ts';
import { useTeam } from '../../shared/team.tsx';
import { ChannelForm } from './channel-form.tsx';
import { Choose } from './choose.tsx';
import { useDictation } from '../calls/index.ts';
import { useJoined } from './joined.tsx';
import { type Held, kept } from './talk.tsx';

/** Whom it is opened with: people, agents, or a team. */
export type To =
  | { with: { kind: 'agent' | 'person'; id: string }[]; title?: string }
  | { team: string }
  | { project: string }
  | { record: string };

/** A conversation that begins with its first message. */
export function NewRoom({
  to,
  name,
  empty,
  onOpen,
  present,
  held,
}: {
  /** Not said yet: one chooses first. */
  to: To | undefined;
  name: string;
  empty: ReactNode;
  /** Those one may name. */
  present?: Present[];
  /** It begins beside something else. */
  held?: Held;
  onOpen(id: string): void;
}) {
  const { mayWork } = useCompany();
  const send = useSend();
  const dictate = useDictation();
  const joined = useJoined();
  const open = useDo<Leaving & { records: string[]; pointed?: Shown }, CaseJ>(
    (path, said) => call('POST', `${path}/talks`, { ...to, ...said }),
    { then: ['cases', 'work'] },
  );
  const key = !to
    ? ''
    : 'team' in to
      ? to.team
      : 'project' in to
        ? to.project
        : 'record' in to
          ? to.record
          : to.with.length === 1
            ? to.with[0]!.id
            : '';
  const begin = joined.sending<Leaving & { pointed?: Shown }>((said) =>
    open.mutateAsync(said).then((c) => onOpen(c.id)),
  );
  const leave = held ? held.sending(begin) : begin;
  return (
    <>
      <Conversation
        items={[]}
        empty={empty}
        composer={
          mayWork
            ? {
                ...kept(held?.draftKey ?? `talk:new:${key}`),
                placeholder: !to
                  ? t('choose_first')
                  : 'record' in to
                    ? t('write_on_record')
                    : t('write_to', { name }),
                busy: open.isPending || !to,
                onSend: leave,
                adds: [...(held?.adds ?? []), ...joined.adds],
                things: [...(held?.things ?? []), ...joined.things],
                ...(held && {
                  // Where a keyboard would cover the page, one reads first.
                  autoFocus: matchMedia('(hover: hover)').matches,
                  offers: held.offers.map((text) => ({
                    text,
                    onClick: () => void leave({ text, files: [] }).catch(() => {}),
                  })),
                }),
                ...(present && { present }),
                upload: send,
                dictate,
              }
            : undefined
        }
      />
      {joined.picker}
    </>
  );
}

/** To whom? One: a talk of two. Several: a group. */
export function NewTalk() {
  const { id: company, mayManage, me } = useCompany();
  const { agents, people, who, loaded } = useTeam();
  const [choice, choose] = useState<string[]>();
  const [title, setTitle] = useState('');
  const [opening, channel] = useState(false);
  const go = useNavigate();
  const others = [...people.filter((p) => p.id !== me.id), ...agents];
  // Only one to talk to: there is nothing to choose.
  const chosen = choice ?? (others.length === 1 ? [others[0]!.id] : []);
  const them = chosen.flatMap((id) => who(id) ?? []);
  // Known by halves, the only one there would look chosen.
  if (!loaded) return <Loading />;
  if (!others.length)
    return (
      <div className="cm">
        <h1 className="sr">{t('new_talk')}</h1>
        <Empty>
          <p>{t('no_agent_yet')}</p>
          {mayManage && (
            <Link
              className="btn pri"
              to="/c/$company/agents/$agent"
              params={{ company, agent: 'new' }}
            >
              {t('new_agent')}
            </Link>
          )}
        </Empty>
      </div>
    );
  const several = them.length > 1;
  return (
    <div className="cm">
      <h1 className="sr">{t('new_talk')}</h1>
      <NewRoom
        to={
          them.length
            ? {
                with: them.map(({ kind, id }) => ({ kind, id })),
                ...(several && title.trim() ? { title } : {}),
              }
            : undefined
        }
        name={several && title.trim() ? title.trim() : them.map((w) => w.name).join(', ')}
        onOpen={(id) => void go({ to: '/c/$company/talks/$talk', params: { company, talk: id } })}
        empty={
          <div className="hello">
            <h2>{t('talk_to_whom')}</h2>
            <Choose value={chosen} onChange={choose} />
            {several && (
              <input
                className="inp"
                maxLength={80}
                aria-label={t('group_name')}
                placeholder={t('group_name_ex')}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            )}
            <p className="tx">{t(several ? 'group_tip' : 'several_tip')}</p>
            {!them.length && (
              <Button kind="gh" icon="hash" onClick={() => channel(true)}>
                {t('open_channel_instead')}
              </Button>
            )}
          </div>
        }
      />
      {opening && <ChannelForm onClose={() => channel(false)} />}
    </div>
  );
}
