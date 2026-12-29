// What is on the screen, given to whoever has no Suscito: a table for a spreadsheet, or a sheet of paper.
import type { Condition, Field, Query } from '@kete/base';
import { Button, Dialog, FormError, Seg } from '@kete/ui';
import { useState } from 'react';
import { call, type ModelJ, useCompany, useDo } from '../../shared/api.ts';
import { currentLocale, t } from '../../i18n/index.ts';
import { saved } from './saved.ts';

export interface Told {
  model: ModelJ;
  /** The name of the page, or of the view. */
  name: string;
  where: Condition[];
  order: Query['order'];
  fields: Field[];
}
const dayHere = () => new Date().toLocaleDateString('sv');

export function ExportTable({
  told: { model, name, where, order, fields },
  onClose,
}: {
  told: Told;
  onClose(): void;
}) {
  const [all, setAll] = useState(false);
  const { me } = useCompany();
  const get = useDo<void, { csv: string; n: number }>(
    (path) =>
      call('POST', `${path}/export/${model.id}`, {
        where,
        order,
        ...(!all && { fields: fields.map((f) => f.key) }),
        lang: currentLocale(),
        asker: { me: me.id, day: dayHere() },
      }),
    { quiet: true },
  );
  return (
    <Dialog title={t('export_named', { name })} onClose={onClose}>
      <div className="ed">
        <p>{t(where.length ? 'export_filtered' : 'export_every')}</p>
        <div className="fd">
          <span>{t('columns')}</span>
          <Seg
            name={t('columns')}
            value={all ? 'all' : 'shown'}
            onChange={(v) => setAll(v === 'all')}
            options={[
              ['shown', t('export_shown')],
              ['all', t('export_all')],
            ]}
          />
          {!all && <p className="tx">{fields.map((f) => f.label).join(', ')}</p>}
        </div>
        <FormError error={get.error} />
        <div className="row">
          <Button
            kind="pri"
            icon="download"
            busy={get.isPending}
            onClick={() =>
              get.mutate(undefined, {
                onSuccess: ({ csv }) => {
                  saved(`${name}.csv`, csv);
                  onClose();
                },
              })
            }
          >
            {t('export_get')}
          </Button>
          <Button kind="gh" onClick={onClose}>
            {t('cancel')}
          </Button>
        </div>
        <p className="tx">{t('export_tip')}</p>
      </div>
    </Dialog>
  );
}
