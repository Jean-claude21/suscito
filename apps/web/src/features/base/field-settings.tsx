// What is rarely set on a field: kept one step away.
import type { Field as ModelField, Value } from '@kete/base';
import { Button, Field, IconButton } from '@kete/ui';
import { t } from '../../i18n/index.ts';
import type { Draft } from './drafts.ts';
import { restarted } from '@kete/base/blocks';
import { Control } from './inputs.tsx';
import { Among } from './gather-pick.tsx';
import { CalcPick, CurrencyPick, PullPick } from './pickers.tsx';

type Asked = NonNullable<Draft['show']>[number];
const IS = {
  any: 'is_any',
  filled: 'is_filled',
  empty: 'is_empty',
  equal: 'is_equal',
  not: 'is_not',
} as const;
const starts = (d: Draft) => !['file', 'lines', 'serial'].includes(d.kind) && d.id !== 'title';

/** Asked only when another field says so. */
function ShowPick({
  draft,
  drafts,
  onChange,
}: {
  draft: Draft;
  drafts: Draft[];
  onChange(next: Asked[] | undefined): void;
}) {
  const among = drafts.filter((d) => d.id !== draft.id && d.label.trim() && d.kind !== 'lines');
  const show = draft.show ?? [];
  const set = (i: number, next: Asked | undefined) => {
    const list = next ? show.with(i, next) : show.filter((_, n) => n !== i);
    onChange(list.length ? list : undefined);
  };
  const begin = (d: Draft): Asked =>
    d.kind === 'choice'
      ? { field: d.id, is: 'any', value: [] }
      : d.kind === 'checkbox'
        ? { field: d.id, is: 'equal', value: true }
        : { field: d.id, is: 'filled' };
  if (!among.length) return null;
  return (
    <div className="filt" role="group" aria-label={t('show_when')}>
      <h4>{t('show_when')}</h4>
      {!show.length && <p className="tx">{t('show_always')}</p>}
      {show.map((c, i) => {
        const on = drafts.find((d) => d.id === c.field);
        if (!on) return null;
        const chosen = [c.value ?? []].flat() as string[];
        return (
          <div key={i} className="cond">
            <select
              className="inp"
              aria-label={t('field')}
              value={c.field}
              onChange={(e) => set(i, begin(among.find((d) => d.id === e.target.value)!))}
            >
              {among.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            {on.kind === 'checkbox' ? (
              <select
                className="inp"
                aria-label={t('value')}
                value={String(c.is === 'equal' ? c.value : c.is === 'filled')}
                onChange={(e) =>
                  set(i, { field: c.field, is: 'equal', value: e.target.value === 'true' })
                }
              >
                <option value="true">{t('yes')}</option>
                <option value="false">{t('no')}</option>
              </select>
            ) : (
              <select
                className="inp"
                aria-label={t('compares')}
                value={c.is}
                onChange={(e) => {
                  const is = e.target.value as Asked['is'];
                  set(i, { field: c.field, is, ...(is === 'any' && { value: chosen }) });
                }}
              >
                {[
                  ...new Set([...(on.kind === 'choice' ? ['any'] : []), 'filled', 'empty', c.is]),
                ].map((is) => (
                  <option key={is} value={is}>
                    {t(IS[is as Asked['is']])}
                  </option>
                ))}
              </select>
            )}
            <IconButton
              icon="x"
              name={t('remove_condition', { field: on.label })}
              onClick={() => set(i, undefined)}
            />
            {on.kind === 'choice' && c.is === 'any' && (
              <Picks
                name={t('value')}
                all={on.options.filter((o) => o.trim()).map((o) => [o, o])}
                chosen={chosen}
                onChange={(value) => set(i, { ...c, value })}
              />
            )}
          </div>
        );
      })}
      {show.length < 3 && (
        <Button
          kind="gh"
          icon="plus"
          onClick={() =>
            onChange([...show, begin(among.find((d) => d.kind === 'choice') ?? among[0]!)])
          }
        >
          {t('add_condition')}
        </Button>
      )}
    </div>
  );
}

export function Picks({
  name,
  all,
  chosen,
  onChange,
}: {
  name: string;
  all: [string, string][];
  chosen: string[];
  onChange(next: string[]): void;
}) {
  return (
    <span className="picks" role="group" aria-label={name}>
      {all.map(([key, label]) => {
        const on = chosen.includes(key);
        return (
          <button
            key={key}
            type="button"
            className={on ? 'on' : ''}
            aria-pressed={on}
            onClick={() => onChange(on ? chosen.filter((x) => x !== key) : [...chosen, key])}
          >
            {label}
          </button>
        );
      })}
    </span>
  );
}

const WAYS = { '': 'start_none', value: 'start_value', by: 'start_by_link' } as const;

/** What it holds before anyone writes in it. */
function StartPick({
  draft: d,
  drafts,
  set,
}: {
  draft: Draft;
  drafts: Draft[];
  set(patch: object): void;
}) {
  // The lines it begins with come with its application, and stay as they are.
  if (d.kind === 'lines' || !('start' in d || starts(d))) return null;
  const start = 'start' in d ? d.start : undefined;
  const links = drafts.flatMap((l) =>
    l.kind === 'link' && !l.multiple && l.id !== d.id && l.label.trim()
      ? [{ id: l.id, label: l.label, model: l.model }]
      : [],
  );
  const how: keyof typeof WAYS | 'now' = !start
    ? ''
    : 'by' in start
      ? 'by'
      : 'now' in start
        ? 'now'
        : 'value';
  const now = d.kind === 'date' || d.kind === 'who';
  const ways: (keyof typeof WAYS | 'now')[] = [
    '',
    ...(now ? (['now'] as const) : []),
    ...(['link', 'who', 'date'].includes(d.kind) ? [] : (['value'] as const)),
    ...(links.length ? (['by'] as const) : []),
  ];
  if (ways.length === 1 && !start) return null;
  return (
    <>
      <Field label={t('start')}>
        <select
          className="inp"
          value={how}
          onChange={(e) => {
            const next = e.target.value;
            set({
              start: {
                '': undefined,
                now: { now: true },
                value: { value: d.kind === 'checkbox' ? true : '' },
                by: { by: links[0]?.id, read: '' },
              }[next],
            });
          }}
        >
          {[...new Set([...ways, how])].map((w) => (
            <option key={w} value={w}>
              {t(w === 'now' ? (d.kind === 'who' ? 'start_now_who' : 'start_now_date') : WAYS[w])}
            </option>
          ))}
        </select>
      </Field>
      {how === 'now' && !!d.show?.length && <p className="tx">{t('start_now_shown')}</p>}
      {how === 'by' && (
        <PullPick
          start={start as { by: string; read: string }}
          links={links}
          kind={d.kind}
          target={d.kind === 'link' ? d.model : undefined}
          onChange={(next) => set({ start: next })}
        />
      )}
      {how === 'value' && (
        <div className="fd">
          <span>{t('value')}</span>
          <Control
            field={{ ...d, key: d.id, required: false } as unknown as ModelField}
            name={t('value')}
            value={fromStart(d, (restarted(d) as { start: { value: unknown } }).start.value)}
            onChange={(v) =>
              set({
                start: {
                  value: typeof v === 'object' && 'amount' in v ? v.amount : (v ?? ''),
                },
              })
            }
          />
        </div>
      )}
    </>
  );
}
const fromStart = (d: Draft, value: unknown): Value | undefined =>
  value === ''
    ? undefined
    : d.kind === 'money'
      ? { amount: String(value), currency: d.currency ?? 'EUR' }
      : (value as Value);

export function FieldSettings({
  draft: d,
  drafts,
  here,
  sections,
  onChange,
  onMove,
}: {
  draft: Draft;
  drafts: Draft[];
  /** The table it is in, once that is kept. */
  here: string | undefined;
  sections: string[];
  onChange(patch: object): void;
  /** Among those of its section. Undefined at the end of the way. */
  onMove: { up: (() => void) | undefined; down: (() => void) | undefined };
}) {
  const counts = d.kind === 'number' || d.kind === 'money';
  const calc = counts ? d.calc : undefined;
  const among = drafts.filter(
    (o) => o.id !== d.id && o.label.trim() && (o.kind === 'number' || o.kind === 'money'),
  );
  const lines = drafts.flatMap((o) => (o.kind === 'lines' && !o.calc ? [o] : []));
  const instead = counts ? d.instead : undefined;
  const alike = among.filter(
    (o) =>
      o.kind === d.kind &&
      (o.kind !== 'money' || d.kind !== 'money' || (o.currency ?? 'EUR') === (d.currency ?? 'EUR')),
  );
  const said = [
    calc && t('gather' in calc ? 'is_gathered' : 'is_calculated'),
    d.kind === 'lines' && d.calc && t('is_calculated'),
    'start' in d && d.start && t('by' in d.start ? 'is_pulled' : 'is_started'),
    d.show && t('is_sometimes'),
    d.help && t('is_explained'),
    d.kind === 'money' && (d.currency ?? 'EUR'),
    d.kind === 'number' && d.unit,
    d.kind === 'text' && d.format && d.format !== 'plain' && t(`format_${d.format}`),
  ].filter(Boolean);
  return (
    <details className="more">
      <summary>
        {t('more_settings')}
        {said.length > 0 && <i>{said.join(' · ')}</i>}
      </summary>
      <div>
        {counts && (
          <CalcPick
            calc={calc}
            among={among}
            lines={lines}
            here={here}
            counting={d}
            onChange={(next) =>
              onChange({
                calc: next,
                ...(next ? { start: undefined, required: false } : { instead: undefined }),
              })
            }
          />
        )}
        {d.kind === 'number' && calc && 'do' in calc && calc.do === 'subtract' && (
          <span className="opts">
            <label>
              <input
                type="checkbox"
                checked={d.min === 0}
                onChange={(e) => onChange({ min: e.target.checked ? 0 : undefined })}
              />
              {t('calc_floor')}
            </label>
          </span>
        )}
        {calc && (alike.length > 0 || instead) && (
          <Among
            label={t('instead')}
            help={t('instead_tip')}
            all={alike}
            value={instead}
            none={t('instead_none')}
            onChange={(id) => onChange({ instead: id || undefined })}
          />
        )}
        {!calc && starts(d) && <StartPick draft={d} drafts={drafts} set={onChange} />}
        {d.kind === 'money' && (
          <CurrencyPick value={d.currency} onChange={(currency) => onChange({ currency })} />
        )}
        {d.kind === 'number' && (
          <Field label={t('field_unit')}>
            <input
              className="inp"
              maxLength={12}
              value={d.unit ?? ''}
              onChange={(e) => onChange({ unit: e.target.value || undefined })}
            />
          </Field>
        )}
        {d.kind === 'text' && !d.long && (
          <Field label={t('format')}>
            <select
              className="inp"
              value={d.format ?? 'plain'}
              onChange={(e) => onChange({ format: e.target.value })}
            >
              {(['plain', 'email', 'phone', 'url'] as const).map((f) => (
                <option key={f} value={f}>
                  {t(`format_${f}`)}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t('field_help')}>
          <input
            className="inp"
            maxLength={200}
            placeholder={t('field_help_ex')}
            value={d.help ?? ''}
            onChange={(e) => onChange({ help: e.target.value || undefined })}
          />
        </Field>
        {d.id !== 'title' && (
          <ShowPick draft={d} drafts={drafts} onChange={(show) => onChange({ show })} />
        )}
        <div className="row">
          {sections.length > 0 && d.id !== 'title' && (
            <Field label={t('section')}>
              <select
                className="inp"
                value={d.section ?? ''}
                onChange={(e) => onChange({ section: e.target.value || undefined })}
              >
                <option value="">{t('section_none')}</option>
                {sections.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
          )}
          <Button kind="gh" icon="up" disabled={!onMove.up} onClick={onMove.up}>
            {t('move_up')}
          </Button>
          <Button kind="gh" icon="down" disabled={!onMove.down} onClick={onMove.down}>
            {t('move_down')}
          </Button>
        </div>
      </div>
    </details>
  );
}
