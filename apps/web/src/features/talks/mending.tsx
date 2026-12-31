import { type Choice, Icon, Sure, tell } from '@kete/ui';
import { type ReactNode, useState } from 'react';
import { call, type RunJ, type SaidJ, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';

/** What one says better: kept where it was said. */
export const useRewrite = () =>
  useDo<{ said: SaidJ; text: string }>(
    (path, { said, text }) =>
      call('PUT', `${path}/cases/${said.case}/messages/${said.id}/text`, { text }),
    { then: ['case', 'cases'] },
  );

/** Copies it, says it better, takes it back: for behind « ⋯ ». `ask`: the question to draw. */
export function useMending(
  said: SaidJ,
  onRewrite: (() => void) | undefined,
): { copy: Choice[]; mend: Choice[]; ask: ReactNode } {
  const { me, mayWork } = useCompany();
  const [sure, setSure] = useState(false);
  const remove = useDo<void>(
    (path) => call('DELETE', `${path}/cases/${said.case}/messages/${said.id}`),
    { then: ['case', 'cases', 'files'] },
  );
  const mine = mayWork && said.actor.kind === 'person' && said.actor.id === me.id;
  const copied = () =>
    void navigator.clipboard.writeText(said.text).then(
      () => tell(t('message_copied')),
      () => tell(t('copy_refused')),
    );
  return {
    copy: said.text ? [{ icon: 'copy', text: t('copy'), onClick: copied }] : [],
    mend: mine
      ? [
          ...(said.vote || !onRewrite
            ? []
            : [{ icon: 'pen' as const, text: t('change'), onClick: onRewrite }]),
          { icon: 'trash', text: t('delete'), grave: true, onClick: () => setSure(true) },
        ]
      : [],
    ask: sure && (
      <Sure
        title={t('delete_message')}
        text={t(said.replies ? 'delete_message_thread' : 'delete_message_tip')}
        action={t('delete')}
        onYes={() => remove.mutate()}
        onClose={() => setSure(false)}
      />
    ),
  };
}

/** Makes an agent stop, at work or about to be. */
export const useStop = (talk: string) =>
  useDo<string>((path, run) => call('POST', `${path}/cases/${talk}/runs/${run}/stop`), {
    then: ['case', 'work'],
  });

/** Who made it stop, where it stopped. */
export function Stopped({ run }: { run: RunJ }) {
  const { nameOf } = useTeam();
  return (
    <p className="why1">
      <Icon name="x" size={13} />
      {t('stopped_by', {
        who: nameOf({ kind: 'agent', id: run.agent! }),
        by: nameOf(run.stopped!.by),
      })}
    </p>
  );
}
