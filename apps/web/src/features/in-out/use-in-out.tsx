import type { Choice } from '@kete/ui';
import { type ReactNode, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { useMay } from '../../shared/rights.ts';
import { useTeam } from '../../shared/team.tsx';
import { inWords, live } from '../base/index.ts';
import { ExportTable, type Told } from './export.tsx';
import { ImportTable } from './import.tsx';
import { PrintList } from './print.tsx';

/** What brings a table in and takes a list out: the gestures, and the window each one opens. */
export function useInOut(told: Told): { gestures: Choice[]; window: ReactNode } {
  const [doing, go] = useState<'in' | 'out' | 'paper' | null>(null);
  const may = useMay();
  const { who } = useTeam();
  const { model, where } = told;
  const close = () => go(null);
  return {
    gestures: [
      ...(may.write(model.id)
        ? [{ icon: 'table' as const, text: t('import_table'), onClick: () => go('in') }]
        : []),
      { icon: 'download', text: t('export'), onClick: () => go('out') },
      { icon: 'file', text: t('print_list'), onClick: () => go('paper') },
    ],
    window:
      doing === 'in' ? (
        <ImportTable model={model} onClose={close} />
      ) : doing === 'out' ? (
        <ExportTable told={told} onClose={close} />
      ) : doing === 'paper' ? (
        <PrintList told={told} said={inWords(where, live(model), who)} onDone={close} />
      ) : null,
  };
}
