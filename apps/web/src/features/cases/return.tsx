import { Button, Icon } from '@kete/ui';
import { fullDate, t } from '../../i18n/index.ts';
import { call, type RunJ, useCompany, useDo } from '../../shared/api.ts';

/** An agent said when it comes back. A person may not want to wait, or not want it at all. */
export function Return({ run, talk }: { run: RunJ; talk: string }) {
  const { mayWork } = useCompany();
  const decide = useDo<'now' | 'never'>(
    (path, when) => call('POST', `${path}/cases/${talk}/returns/${run.id}`, { when }),
    { then: ['case', 'cases'] },
  );
  return (
    <div className="ret">
      <Icon name="clock" size={14} />
      <span>
        <b>{t(run.back ? 'comes_back' : 'planned_at', { at: fullDate(run.notBefore!) })}</b>
        <i>{run.back}</i>
      </span>
      {mayWork && (
        <div className="row">
          <Button kind="gh" busy={decide.isPending} onClick={() => decide.mutate('now')}>
            {t('go_on_now')}
          </Button>
          <Button kind="gh" busy={decide.isPending} onClick={() => decide.mutate('never')}>
            {t('cancel')}
          </Button>
        </div>
      )}
    </div>
  );
}
/** One that waits for its moment, and not for a machine. */
export const comesBack = (run: RunJ) =>
  run.state === 'ready' && !!run.back && !!run.notBefore && new Date(run.notBefore) > new Date();
