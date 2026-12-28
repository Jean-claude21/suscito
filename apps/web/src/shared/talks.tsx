import { Icon, type IconName } from '@kete/ui';
import type { ReactNode } from 'react';
import { t } from '../i18n/index.ts';
import { type TalkJ, useCompany, useKeptTalks, useMyTalks } from './api.ts';
import { Face, useTeam, type Who } from './team.tsx';

export interface TalkAs {
  kind: 'agent' | 'person' | 'group' | 'team' | 'project' | 'channel' | 'record';
  /** What it is called, for who reads. */
  name: string;
  /** The others in it, those who are still there. */
  others: Who[];
  face(size: number): ReactNode;
}
/** A conversation, as who reads would call it: a person by their name, a group by its own. */
export function useTalkAs(): (talk: TalkJ) => TalkAs {
  const { me } = useCompany();
  const { who, teams, work } = useTeam();
  return (talk) => {
    const others = talk.members.flatMap((m) => (m.id === me.id ? [] : (who(m.id) ?? [])));
    const all = others.map((o) => o.name).join(', ');
    if (talk.agent) {
      const agent = who(talk.agent);
      return {
        kind: 'agent',
        name: talk.title,
        others,
        face: (size) => <Face who={agent} size={size} />,
      };
    }
    if (talk.team) {
      const team = teams.find((g) => g.id === talk.team);
      return {
        kind: 'team',
        name: team?.definition.name ?? t('team'),
        others,
        face: (size) => <Badge size={size} />,
      };
    }
    if (talk.project)
      return {
        kind: 'project',
        name: work?.projects.find((p) => p.id === talk.project)?.definition.name ?? t('project'),
        others,
        face: (size) => <Badge size={size} icon="flag" />,
      };
    if (talk.channel)
      return {
        kind: 'channel',
        name: talk.title,
        others,
        face: (size) => <Badge size={size} icon={CHANNEL[talk.channel!]} />,
      };
    if (talk.record)
      return {
        kind: 'record',
        name: talk.title,
        others,
        face: (size) => <Badge size={size} icon="table" />,
      };
    if (!talk.group)
      return {
        kind: 'person',
        name: others[0]?.name ?? t('someone_gone'),
        others,
        face: (size) => <Face who={others[0]} size={size} />,
      };
    return {
      kind: 'group',
      name: talk.title || all || t('only_you'),
      others,
      face: (size) => <Several who={others} size={size} />,
    };
  };
}

/** What stands before the name of each kind of channel. */
export const CHANNEL = { talk: 'hash', news: 'horn', private: 'lock' } as const;

export const Badge = ({ size, icon = 'users' }: { size: number; icon?: IconName }) => (
  <span className="bdg" style={{ width: size, height: size }}>
    <Icon name={icon} size={size * 0.52} />
  </span>
);
/** Two of them stand for all. */
function Several({ who, size }: { who: Who[]; size: number }) {
  if (who.length < 2) return who[0] ? <Face who={who[0]} size={size} /> : <Badge size={size} />;
  return (
    <span className="sev" style={{ width: size, height: size }}>
      {who.slice(0, 2).map((w) => (
        <Face key={w.id} who={w} size={size * 0.66} />
      ))}
    </span>
  );
}

/** How much is not read, conversation by conversation. */
export function useUnread() {
  const { me } = useCompany();
  const { data: kept = [] } = useKeptTalks();
  const others = useMyTalks().data?.pages.flat() ?? [];
  const talks = [...kept, ...others.filter((c) => !kept.some((k) => k.id === c.id))].filter(
    (c) => c.unread > 0 && !(c.channel && c.state === 'closed'),
  );
  return {
    talks: talks.length,
    /** In the talk of a team, or alone with someone. */
    with: (id: string) =>
      talks
        .filter((c) =>
          c.team || c.agent || c.project
            ? c.team === id || c.agent === id || c.project === id
            : !c.group &&
              !c.channel &&
              !c.record &&
              c.members.some((m) => m.id === id && id !== me.id),
        )
        .reduce((n, c) => n + c.unread, 0),
  };
}
