import { Field, Seg } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { call, type TalkJ, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { Editing } from '../../shared/editing.tsx';
import { Choose } from './choose.tsx';

type Kind = NonNullable<TalkJ['channel']>;

/** Opens a channel, or changes one. `at`: the team or the project it is opened from. */
export function ChannelForm({
  talk,
  at,
  onClose,
}: {
  talk?: TalkJ;
  at?: string | undefined;
  onClose(): void;
}) {
  const { id: company, me, mayManage } = useCompany();
  const { teams, work, who, isIn, all } = useTeam();
  const go = useNavigate();
  const mine = (all: { definition: { members: { id: string }[] } }) =>
    mayManage || all.definition.members.some((m) => m.id === me.id);
  const ours = teams.filter((g) => mayManage || isIn(g, me.id));
  const projects = (work?.projects ?? []).filter((p) => !p.definition.ended && mine(p));
  const places = [
    ...ours.map((g) => ({ key: `team:${g.id}`, name: g.definition.name })),
    ...projects.map((p) => ({ key: `project:${p.id}`, name: p.definition.name })),
  ];
  const [kind, setKind] = useState<Kind>(talk?.channel ?? (places.length ? 'talk' : 'private'));
  const [place, setPlace] = useState(
    places.find((p) => p.key.endsWith(`:${at}`))?.key ?? places[0]?.key ?? '',
  );
  const [name, setName] = useState(talk?.title ?? '');
  const [about, setAbout] = useState(talk?.about ?? '');
  const news = kind === 'news';
  /** Of the team or the project: in it without being invited. */
  const already =
    kind !== 'talk'
      ? []
      : talk
        ? talk.members.filter((m) => m.home).map((m) => m.id)
        : place.startsWith('team:')
          ? all
              .filter((w) => ours.some((g) => place === `team:${g.id}` && isIn(g, w.id)))
              .map((w) => w.id)
          : (projects.find((p) => place === `project:${p.id}`)?.definition.members ?? []).map(
              (m) => m.id,
            );
  const [chosen, choose] = useState(
    (talk?.members ?? [])
      .filter((m) => m.id !== me.id && (news ? m.posts : !m.home) && who(m.id))
      .map((m) => m.id),
  );
  const save = useDo<void, { id: string } | null>(
    (path) => {
      const them = news
        ? { publish: [me.id, ...chosen] }
        : {
            members: chosen
              .filter((id) => !already.includes(id))
              .map((id) => ({ kind: who(id)!.kind, id })),
          };
      const [what, id] = place.split(':') as ['team' | 'project', string];
      return talk
        ? call('POST', `${path}/channels/${talk.id}`, { name, about, ...them })
        : call('POST', `${path}/channels`, {
            kind,
            name,
            about,
            ...them,
            ...(kind === 'talk' && { [what]: id }),
          });
    },
    { then: ['case', 'cases'], quiet: true },
  );
  const kinds: [Kind, string][] = [
    ...(places.length ? [['talk', t('channel_talk')] as [Kind, string]] : []),
    ['private', t('channel_private')],
    ...(mayManage ? [['news', t('channel_news')] as [Kind, string]] : []),
  ];
  return (
    <Editing
      may
      title={talk ? t('change_channel') : t('new_channel')}
      ready={!!name.trim()}
      action={t(talk ? 'save' : 'create')}
      onClose={onClose}
      onSave={async () => {
        const made = await save.mutateAsync();
        if (made) void go({ to: '/c/$company/talks/$talk', params: { company, talk: made.id } });
      }}
    >
      {!talk && kinds.length > 1 && (
        <div className="fd">
          <span>{t('channel_kind')}</span>
          <Seg
            name={t('channel_kind')}
            value={kind}
            options={kinds}
            onChange={(next) => {
              setKind(next);
              choose([]);
            }}
          />
          <p className="tx">{t(`channel_${kind}_tip`)}</p>
        </div>
      )}
      <Field label={t('called')}>
        <input
          className="inp"
          required
          autoFocus
          maxLength={60}
          placeholder={t(news ? 'news_ex' : 'channel_ex')}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label={t('channel_about')}>
        <input
          className="inp"
          maxLength={200}
          placeholder={news ? undefined : t('channel_about_ex')}
          value={about}
          onChange={(e) => setAbout(e.target.value)}
        />
      </Field>
      {!talk && kind === 'talk' && (
        <Field label={t('channel_place')}>
          <select className="inp" value={place} onChange={(e) => setPlace(e.target.value)}>
            {places.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="fd">
        <span>{t(news ? 'who_publishes' : kind === 'talk' ? 'who_else' : 'who_is_in')}</span>
        <Choose value={chosen} onChange={choose} people={news} without={already} />
        <p className="tx">{t(news ? 'publishers_tip' : 'newcomers_tip')}</p>
      </div>
    </Editing>
  );
}
