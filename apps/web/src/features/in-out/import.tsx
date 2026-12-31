// A table brought in: where it comes from, where each column goes, what it will do.
import type { Field, Value } from '@kete/base';
import type { Sheet } from '@kete/base/sheet';
import { Button, Dialog, errorText, FormError, Icon, Loading, Problem, Seg, tell } from '@kete/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type ClipboardEvent, type DragEvent, useRef, useState } from 'react';
import { ApiError, call, client, type ModelJ, useCompany, useDo } from '../../shared/api.ts';
import { currentLocale, t } from '../../i18n/index.ts';
import { live, Shown, useUndo } from '../base/index.ts';
import {
  asked,
  bestKey,
  type BroughtJ,
  type Choice,
  fillable,
  guessed,
  recognises,
  send,
  type Sent,
} from './bring.ts';
import { readFile, readSheet } from './workbook.ts';

interface Given {
  sheet: Sheet;
  name: string;
  /** The same one, sent again, is not written twice. */
  id: string;
}
const failed = (code: string) => new ApiError(code, 0);

export function ImportTable({ model, onClose }: { model: ModelJ; onClose(): void }) {
  const [given, give] = useState<Given>();
  return (
    <Dialog wide title={t('import_in', { name: model.name })} onClose={onClose}>
      {given ? (
        <Bring
          key={given.id}
          given={given}
          model={model}
          onClose={onClose}
          onOther={() => give(undefined)}
        />
      ) : (
        <Choose onGiven={give} />
      )}
    </Dialog>
  );
}

/** A file chosen or dropped, or cells copied from a spreadsheet. */
function Choose({ onGiven }: { onGiven(given: Given): void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [error, fail] = useState<Error>();
  const [busy, wait] = useState(false);
  const take = async (name: string, read: () => Promise<Sheet | undefined> | Sheet | undefined) => {
    wait(true);
    fail(undefined);
    try {
      const sheet = await read();
      if (!sheet?.rows.length) throw failed('table_empty');
      if (sheet.rows.length > 5000) throw failed('table_long');
      onGiven({ sheet, name, id: crypto.randomUUID() });
    } catch (e) {
      fail(e instanceof ApiError ? e : failed('table_unreadable'));
    }
    wait(false);
  };
  const file = (f: File | undefined) => f && void take(f.name, () => readFile(f, currentLocale()));
  const paste = (e: ClipboardEvent) => {
    const text = e.clipboardData.getData('text/plain');
    const [first] = e.clipboardData.files;
    e.preventDefault();
    if (first) file(first);
    else if (text.trim()) void take(t('pasted_table'), () => readSheet(text));
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    file(e.dataTransfer.files[0]);
  };
  return (
    <div className="ed">
      <button
        type="button"
        className="dropin"
        data-first
        aria-busy={busy}
        onClick={() => picker.current!.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={drop}
        onPaste={paste}
      >
        <Icon name="table" size={22} />
        <b>{t(busy ? 'loading' : 'choose_table')}</b>
        <span className="tx">{t('choose_table_tip')}</span>
      </button>
      <input
        ref={picker}
        type="file"
        hidden
        aria-label={t('choose_table')}
        accept=".xlsx,.csv,.tsv,.txt,text/csv"
        onChange={(e) => {
          file(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <FormError error={error} />
      <p className="tx">{t('import_tip')}</p>
    </div>
  );
}

function Bring({
  given: { sheet, name, id },
  model,
  onClose,
  onOther,
}: {
  given: Given;
  model: ModelJ;
  onClose(): void;
  onOther(): void;
}) {
  const { id: company, path } = useCompany();
  const lang = currentLocale();
  const fields = live(model).filter(fillable);
  const [choice, set] = useState<Choice>(() => {
    const columns = guessed(sheet, fields);
    return {
      columns,
      by: bestKey(columns, fields),
      over: true,
      adds: false,
      days: lang === 'en' && navigator.language === 'en-US' ? 'mdy' : 'dmy',
    };
  });
  const [step, go] = useState<[number, number]>();
  const [end, finish] = useState<Sent>();
  const undo = useUndo();
  /** What will be done, and what is wrong with it. */
  const wrongs = useRef<HTMLDivElement>(null);
  const address = `${path}/import/${model.id}`;
  const question = asked(sheet, choice, lang);
  const look = useQuery({
    queryKey: [company, 'import', id, choice],
    queryFn: () => call<BroughtJ>('POST', `${address}/look`, question),
    placeholderData: keepPreviousData,
    // What is there may have changed since.
    staleTime: 0,
    gcTime: 0,
    enabled: choice.columns.some(Boolean),
  });
  const back = async ({ changes }: Sent) => {
    for (const change of [...changes].reverse()) await undo.mutateAsync(change);
  };
  const bring = useDo<BroughtJ, Sent>(
    (_, seen) => send(address, question, seen, { id, name, onStep: (n, all) => go([n, all]) }),
    { quiet: true },
  );
  const start = () =>
    look.data &&
    bring.mutate(look.data, {
      onSettled: (sent, error) => {
        for (const key of ['models', 'records', 'record', 'changes'])
          void client.invalidateQueries({ queryKey: [company, key] });
        const done = sent ?? (error as unknown as { done?: Sent }).done;
        if (sent && !sent.refused.length) {
          tell(t('import_done', { made: sent.made, changed: sent.changed }), () => void back(sent));
          onClose();
        } else if (done) finish(done);
      },
    });
  const column = (at: number, field: string | null) => {
    // One field is filled by one column.
    const columns = choice.columns.map((f, i) => (i === at ? field : f === field ? null : f));
    const by = choice.by && columns.includes(choice.by) ? choice.by : bestKey(columns, fields);
    set({ ...choice, columns, by });
  };
  const n = look.data ? look.data.made + look.data.changed : 0;

  if (end)
    return (
      <div className="ed">
        <p role="status">{t('import_done', { made: end.made, changed: end.changed })}</p>
        {bring.error && <Problem error={bring.error} />}
        <Wrongs wrong={end.refused} all={end.refused.length} />
        <div className="row">
          <Button kind="pri" onClick={onClose}>
            {t('close')}
          </Button>
          {end.changes.length > 0 && (
            <Button busy={undo.isPending} onClick={() => void back(end).then(onClose, () => {})}>
              {t('import_undo')}
            </Button>
          )}
        </div>
      </div>
    );
  return (
    <div className="ed bring1">
      <p className="tx">
        {t('import_read', { n: sheet.rows.length, name })}{' '}
        <button type="button" className="lnk" onClick={onOther}>
          {t('other_table')}
        </button>
      </p>
      <ul className="maps1" aria-label={t('where_columns_go')}>
        {sheet.head.map((head, i) => {
          const to = fields.find((f) => f.key === choice.columns[i]);
          const example = sheet.rows.find((r) => r[i])?.[i] ?? '';
          const way = look.data?.columns[i];
          return (
            <li key={i} className={to ? '' : 'off'}>
              <span>
                <b>{head || t('column_n', { n: i + 1 })}</b>
                <i title={example}>{example || t('empty_column')}</i>
              </span>
              <Icon name="arrow" size={14} />
              <span>
                <select
                  className="inp"
                  aria-label={t('column_goes', { name: head || String(i + 1) })}
                  value={choice.columns[i] ?? ''}
                  onChange={(e) => column(i, e.target.value || null)}
                >
                  <option value="">{t('leave_column')}</option>
                  {fields.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
                {to && way?.sample !== undefined && <Read field={to} value={way.sample as Value} />}
              </span>
            </li>
          );
        })}
      </ul>
      <Ways {...{ choice, set, fields }} unsure={!!look.data?.columns.some((c) => c?.unsure)} />
      {look.error ? (
        <Problem error={look.error} retry={() => void look.refetch()} />
      ) : !choice.columns.some(Boolean) ? (
        <p className="tx">{t('no_column')}</p>
      ) : look.data ? (
        <div ref={wrongs}>
          <Count look={look.data} choice={choice} set={set} />
        </div>
      ) : (
        <Loading />
      )}
      {step && (
        <p role="status" className="bring-n">
          <progress max={step[1]} value={step[0]} aria-label={t('importing')} />
          <span className="num">{t('n_of', { n: step[0], all: step[1] })}</span>
        </p>
      )}
      <div className="row">
        <Button
          kind="pri"
          busy={bring.isPending}
          disabled={!n || look.isPlaceholderData || !!look.error}
          onClick={start}
        >
          {t('import_n', { n })}
        </Button>
        <Button kind="gh" disabled={bring.isPending} onClick={onClose}>
          {t('cancel')}
        </Button>
        {!!look.data?.wrongs && (
          <button
            type="button"
            className="lnk"
            onClick={() => wrongs.current?.scrollIntoView({ block: 'center' })}
          >
            {t('import_wrongs', { n: look.data.wrongs })}
          </button>
        )}
      </div>
    </div>
  );
}

/** How a value will be written: what is misread is seen before it is kept. */
const Read = ({ field, value }: { field: Field; value: Value }) => (
  <i className="as1">
    <Shown field={field} value={value} brief />
  </i>
);

function Ways({
  choice,
  set,
  fields,
  unsure,
}: {
  choice: Choice;
  set(next: Choice): void;
  fields: Field[];
  unsure: boolean;
}) {
  const keys = fields.filter((f) => choice.columns.includes(f.key) && recognises(f));
  return (
    <div className="ways1">
      <label className="fd">
        <span>{t('recognised_by')}</span>
        <select
          className="inp"
          value={choice.by ?? ''}
          onChange={(e) => set({ ...choice, by: e.target.value || undefined })}
        >
          {keys.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
          <option value="">{t('recognised_never')}</option>
        </select>
      </label>
      {choice.by && (
        <div className="fd">
          <span>{t('already_there')}</span>
          <Seg
            name={t('already_there')}
            value={choice.over ? 'over' : 'left'}
            onChange={(v) => set({ ...choice, over: v === 'over' })}
            options={[
              ['over', t('bring_up_to_date')],
              ['left', t('leave_as_is')],
            ]}
          />
        </div>
      )}
      {unsure && (
        <div className="fd">
          <span>{t('days_read')}</span>
          <Seg
            name={t('days_read')}
            value={choice.days}
            onChange={(days) => set({ ...choice, days })}
            options={[
              ['dmy', t('day_first')],
              ['mdy', t('month_first')],
            ]}
          />
        </div>
      )}
    </div>
  );
}

/** What it will do, said before it is done. */
function Count({ look, choice, set }: { look: BroughtJ; choice: Choice; set(next: Choice): void }) {
  const said = (['made', 'changed', 'same', 'left'] as const).filter(
    (k) => look[k] || k === 'made',
  );
  const lacking = look.missing.filter((m) => m.may);
  return (
    <section className="count1" aria-label={t('what_import_does')}>
      <dl>
        {said.map((k) => (
          <div key={k}>
            <dt>{t(`import_${k}`, { n: look[k] })}</dt>
            <dd className="num">{look[k]}</dd>
          </div>
        ))}
        {look.skip.length > 0 && (
          <div>
            <dt>{t('import_out', { n: look.skip.length })}</dt>
            <dd className="num">{look.skip.length}</dd>
          </div>
        )}
      </dl>
      {lacking.length > 0 && (
        <label className="yes">
          <input
            type="checkbox"
            checked={choice.adds}
            onChange={(e) => set({ ...choice, adds: e.target.checked })}
          />
          <span>
            {t('import_adds')}
            {lacking.map((m) => (
              <i key={m.field} className="tx">
                {m.label} : {m.names.slice(0, 6).join(', ')}
                {m.names.length > 6 && '…'}
              </i>
            ))}
          </span>
        </label>
      )}
      <Wrongs wrong={look.wrong} all={look.wrongs} />
    </section>
  );
}

function Wrongs({ wrong, all }: { wrong: BroughtJ['wrong']; all: number }) {
  if (!wrong.length) return null;
  return (
    <details className="wrongs1" open={all <= 5}>
      <summary>{t('import_wrongs', { n: all })}</summary>
      <ul>
        {wrong.map((w, i) => (
          <li key={i}>
            <b>{t('line_n', { n: w.line })}</b>{' '}
            {w.why === 'refused'
              ? errorText(new ApiError(w.what ?? '', 0, w.details))
              : t(`misread_${w.why}`, { field: w.field ?? '', what: w.what ?? '' })}
            {w.out && w.why !== 'refused' && ` ${t('line_stays_out')}`}
          </li>
        ))}
      </ul>
      {all > wrong.length && <p className="tx">{t('and_more', { n: all - wrong.length })}</p>}
    </details>
  );
}
