import { Loading, Problem } from '@kete/ui';
import { t } from '../../i18n/index.ts';
import { client, useCompany, useRecordTalk } from '../../shared/api.ts';
import { useTeam } from '../../shared/team.tsx';
import { NewRoom } from './new.tsx';
import { named, TalkRoom } from './talk.tsx';

/** What is said of a record, beside it: with colleagues and agents, whoever one names. */
export function RecordTalk({ record, title }: { record: string; title: string }) {
  const { id: company, me } = useCompany();
  const { all, placeText } = useTeam();
  const { data, error, refetch } = useRecordTalk(record);
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!data) return <Loading />;
  if (data.talk) return <TalkRoom key={data.talk} id={data.talk} here />;
  return (
    <NewRoom
      to={{ record }}
      name={title}
      present={named(
        all.filter((w) => w.id !== me.id),
        placeText,
      )}
      onOpen={(talk) => client.setQueryData([company, 'record-talk', record], { talk })}
      empty={
        <div className="hello">
          <p className="tx">{t('record_talk_tip')}</p>
        </div>
      }
    />
  );
}
