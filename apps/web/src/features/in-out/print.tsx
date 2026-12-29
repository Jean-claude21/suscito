// Every record of a list on paper, and nothing of what surrounds it on the screen.
import { Loading, tell } from '@kete/ui';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { call, type EntryJ, useCompany } from '../../shared/api.ts';
import { currentLocale, t } from '../../i18n/index.ts';
import { Shown } from '../base/index.ts';
import type { Told } from './export.tsx';

/** Beyond, it is a book: a table for a spreadsheet serves better. */
const MOST = 2000;

/** Reads them all, then opens the window where one prints, or keeps a PDF. */
export function PrintList({
  told: { model, name, where, order, fields },
  said,
  onDone,
}: {
  told: Told;
  /** What was chosen among them, in words. */
  said: string;
  onDone(): void;
}) {
  const { path, name: company } = useCompany();
  const [rows, setRows] = useState<EntryJ[]>();
  useEffect(() => {
    let gone = false;
    const read = async () => {
      const all: EntryJ[] = [];
      let after: string | null = null;
      do {
        const page: { records: EntryJ[]; next: string | null } = await call(
          'POST',
          `${path}/records/list`,
          {
            model: model.id,
            where,
            order,
            limit: 200,
            asker: { day: new Date().toLocaleDateString('sv') },
            ...(after && { after }),
          },
        );
        all.push(...page.records);
        after = page.next;
      } while (after && all.length < MOST && !gone);
      if (!gone) setRows(all);
    };
    read().catch((error: unknown) => {
      tell(error as Error);
      onDone();
    });
    return () => void (gone = true);
    // Read once: what is printed is what was there when it was asked.
  }, []);
  useEffect(() => {
    if (!rows) return;
    // The names of linked records come a moment after the records.
    const soon = setTimeout(() => {
      window.print();
      onDone();
    }, 600);
    return () => clearTimeout(soon);
  }, [rows]);
  const shown = fields.filter((f) => f.kind !== 'file');
  return createPortal(
    <>
      {!rows && <Loading />}
      <section className="paper1" aria-hidden="true">
        <header>
          <h1>{name}</h1>
          <p>
            {[
              company,
              said,
              new Date().toLocaleDateString(currentLocale(), { dateStyle: 'long' }),
              t('n_records', { n: rows?.length ?? 0 }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </header>
        <table>
          <thead>
            <tr>
              {shown.map((f) => (
                <th key={f.key} className={['number', 'money'].includes(f.kind) ? 'vw-n' : ''}>
                  {f.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows?.map((r) => (
              <tr key={r.id}>
                {shown.map((f) => {
                  const value = f.key === 'title' ? r.title : r.values[f.key];
                  return (
                    <td key={f.key} className={['number', 'money'].includes(f.kind) ? 'vw-n' : ''}>
                      {value !== undefined && <Shown field={f} value={value} brief />}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {rows && rows.length >= MOST && <p>{t('print_cut', { n: rows.length })}</p>}
      </section>
    </>,
    document.body,
  );
}
