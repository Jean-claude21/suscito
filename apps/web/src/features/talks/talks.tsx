import { useParams } from '@tanstack/react-router';
import { useCompany, useStory } from '../../shared/api.ts';
import { useTeam } from '../../shared/team.tsx';
import { useAround } from './around.tsx';
import { NewTalk } from './new.tsx';
import { Room } from './room.tsx';
import { TalkRoom } from './talk.tsx';

export function NoTalk() {
  const { mayWork } = useCompany();
  return mayWork ? <NewTalk /> : <div className="cm" />;
}

export function Talk() {
  const { talk } = useParams({ strict: false }) as { talk: string };
  return talk === 'new' ? <NewTalk /> : <OneTalk key={talk} id={talk} />;
}

function OneTalk({ id }: { id: string }) {
  const { data: story } = useStory(id);
  const around = useAround(story?.case);
  const { who } = useTeam();
  const alone = who(story?.case.agent);
  if (!story) return <TalkRoom id={id} />;
  return (
    <Room around={around} agent={alone?.kind === 'agent' ? alone : undefined} talk={id}>
      <TalkRoom id={id} />
    </Room>
  );
}
