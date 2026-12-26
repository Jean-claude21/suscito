import { Button, Dialog, FormError, Loading } from '@kete/ui';
import { t } from '../../i18n/index.ts';
import { call, useDo } from '../../shared/api.ts';
import { type InstalledApp, type Kind, type Removal, useRemoval } from './api.ts';

const KINDS: Kind[] = ['agent', 'team', 'attribution', 'model', 'board', 'view'];
const WHY = new Set(['model_in_use', 'shows_kept']);

/** What goes and what stays, said before it is done. */
export function Removing({ app, onClose }: { app: InstalledApp; onClose(): void }) {
  const { data, error } = useRemoval(app.id);
  const remove = useDo<void>((path) => call('DELETE', `${path}/apps/${app.id}`), {
    then: ['apps', 'work', 'models', 'views', 'boards'],
    quiet: true,
  });
  const lines = (list: Removal['stay'] | Removal['gone']) =>
    KINDS.map((kind) => ({ kind, names: list.filter((x) => x.kind === kind).map((x) => x.name) }))
      .filter(({ names }) => names.length > 0)
      .map(({ kind, names }) => (
        <p key={kind}>
          <b>{t(`app_kind_${kind}`)}</b> {names.join(', ')}
        </p>
      ));
  return (
    <Dialog title={t('app_remove', { name: app.name })} onClose={onClose}>
      {!data && (error ? <FormError error={error} /> : <Loading />)}
      {data && (
        <>
          <dl className="roles app-in">
            {data.gone.length > 0 && (
              <div>
                <dt>{t('app_goes')}</dt>
                <dd>{lines(data.gone)}</dd>
              </div>
            )}
            {data.stay.length > 0 && (
              <div>
                <dt>{t('app_stays')}</dt>
                <dd>
                  {lines(data.stay)}
                  <i>{t(data.stay.every((s) => WHY.has(s.why)) ? 'app_holds' : 'app_used')}</i>
                </dd>
              </div>
            )}
          </dl>
          <FormError error={remove.error} />
          <div className="row">
            <Button
              kind="pri"
              busy={remove.isPending}
              onClick={() => remove.mutate(undefined, { onSuccess: onClose })}
            >
              {t('remove')}
            </Button>
            <Button onClick={onClose}>{t('cancel')}</Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
