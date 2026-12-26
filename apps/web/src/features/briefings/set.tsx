import { Button, Field, Icon, Part } from '@kete/ui';
import { useState } from 'react';
import { type BriefingJ, call, useBriefings, useCompany, useDo } from '../../shared/api.ts';
import { t, when } from '../../i18n/index.ts';
import { useTeam, type Who } from '../../shared/team.tsx';
import { Editing } from '../agents/index.ts';
import { isReady, newStart, TimeFields, timeText } from '../attributions/index.ts';

type AgentWho = Who & { kind: 'agent' };

/** When an agent brings what deserves attention: chosen here, changed or stopped here. */
function Setting({
  agent,
  among,
  known,
  onClose,
}: {
  agent: string;
  /** Those one may choose, when it is not chosen yet. */
  among?: AgentWho[];
  known?: BriefingJ | undefined;
  onClose(): void;
}) {
  const [who, setWho] = useState(agent);
  const [time, setTime] = useState(() => known?.definition.time ?? { ...newStart.time(), hour: 8 });
  const [about, setAbout] = useState(known?.definition.about ?? '');
  const options = { then: ['briefings', 'cases'], quiet: true };
  const save = useDo<void>(
    (path) => call('PUT', `${path}/briefings/${who}`, { time, about }),
    options,
  );
  const stop = useDo<void>((path) => call('DELETE', `${path}/briefings/${who}`), options);
  return (
    <Editing
      may
      title={t('briefing')}
      onClose={onClose}
      ready={isReady(time)}
      onSave={() => save.mutateAsync()}
      onRemove={known && (() => stop.mutateAsync())}
    >
      <p className="tx">{t('briefing_tip')}</p>
      {among && among.length > 1 && (
        <Field label={t('briefing_by')}>
          <select className="inp" value={who} onChange={(e) => setWho(e.target.value)}>
            {among.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <TimeFields start={time} onChange={setTime} />
      <Field label={t('briefing_about')} help={t('optional')}>
        <textarea
          className="inp"
          rows={3}
          maxLength={2000}
          placeholder={t('briefing_about_ex')}
          value={about}
          onChange={(e) => setAbout(e.target.value)}
        />
      </Field>
    </Editing>
  );
}

const useNow = (agent: string) =>
  useDo<void>((path) => call('POST', `${path}/briefings/${agent}/now`), {
    then: ['briefings', 'cases', 'case'],
  });
/** In its conversation, before the first one came. */
export function BriefingAwaited({ talk }: { talk: string }) {
  const { data } = useBriefings();
  const known = data?.find((b) => b.talk === talk);
  const now = useNow(known?.agent ?? '');
  if (!known) return null;
  return (
    <div className="hello">
      <h2>{timeText(known.definition.time)}</h2>
      <p className="tx">{state(known)}</p>
      <Button busy={now.isPending} onClick={() => now.mutate()}>
        {t('briefing_now')}
      </Button>
    </div>
  );
}

/** Beside the conversation with an agent. */
export function BriefingPart({ agent }: { agent: AgentWho }) {
  const { mayWork } = useCompany();
  const { data } = useBriefings();
  const [open, setOpen] = useState(false);
  const now = useNow(agent.id);
  if (!data || !mayWork) return null;
  const known = data.find((b) => b.agent === agent.id);
  return (
    <Part title={t('briefing')}>
      <div className="lines">
        <button type="button" className="line" onClick={() => setOpen(true)}>
          <Icon name="clock" />
          <span>
            <b>{known ? timeText(known.definition.time) : t('briefing_ask')}</b>
            <i>{known ? known.definition.about || state(known) : t('briefing_ask_tip')}</i>
          </span>
        </button>
        {known && (
          <button
            type="button"
            className="line"
            disabled={!!known.looking || now.isPending}
            onClick={() => now.mutate()}
          >
            <Icon name="spark" />
            <span>
              <b>{t(known.looking ? 'briefing_coming' : 'briefing_now')}</b>
            </span>
          </button>
        )}
      </div>
      {open && <Setting agent={agent.id} known={known} onClose={() => setOpen(false)} />}
    </Part>
  );
}
/** How things stand between two briefings. */
export const state = (b: BriefingJ) =>
  b.looked && !b.spoke
    ? t('briefing_nothing', { at: when(b.looked) })
    : t('briefing_next', { at: when(b.at) });

/** For who has none yet: one line, that says what it is. */
export function AskBriefing() {
  const { agents } = useTeam();
  const [open, setOpen] = useState(false);
  return (
    <div className="lines brf-ask">
      <button type="button" className="line" onClick={() => setOpen(true)}>
        <Icon name="clock" />
        <span>
          <b>{t('briefing_ask')}</b>
          <i>{t('briefing_ask_tip')}</i>
        </span>
      </button>
      {open && <Setting agent={agents[0]!.id} among={agents} onClose={() => setOpen(false)} />}
    </div>
  );
}
