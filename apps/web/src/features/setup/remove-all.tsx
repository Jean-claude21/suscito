import { Button, Dialog, FormError, Loading } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import { t } from '../../i18n/index.ts';
import { call, useCompany, useDo } from '../../shared/api.ts';
import { type Kind, type Removal, useRemoval, type WholeApp } from './api.ts';

const KINDS: Kind[] = ['agent', 'team', 'attribution', 'model', 'board', 'view'];
const WHY = new Set(['model_in_use', 'shows_kept']);

/** With all it brought that nobody uses: this one is not taken back. */
export function RemovingAll({ app, onClose }: { app: WholeApp; onClose(): void }) {
  const { id: company } = useCompany();
  const go = useNavigate();
  const { data, error } = useRemoval(app.id);
  const remove = useDo<void>((path) => call('DELETE', `${path}/apps/${app.id}`), {
    then: ['apps', 'menu', 'work', 'models', 'views', 'boards'],
  });
  // One leaves first: what is taken away is no longer there to be read. Why it failed is told there.
  const away = async () => {
    onClose();
    await go({ to: '/c/$company/apps', params: { company } });
    remove.mutate();
  };
  const lines = (list: Removal['stay'] | Removal['gone']) =>
    KINDS.map((kind) => ({ kind, names: list.filter((x) => x.kind === kind).map((x) => x.name) }))
      .filter(({ names }) => names.length > 0)
      .map(({ kind, names }) => (
        <p key={kind}>
          <b>{t(`app_kind_${kind}`)}</b> {names.join(', ')}
        </p>
      ));
  return (
    <Dialog title={t('app_away_all')} onClose={onClose}>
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
          <div className="row">
            <Button kind="pri" onClick={() => void away()}>
              {t('app_away_all')}
            </Button>
            <Button onClick={onClose}>{t('cancel')}</Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
