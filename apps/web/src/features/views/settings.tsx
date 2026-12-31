import type { Field, Measure, Step } from '@kete/base';
import type { View } from '@kete/views';
import { Button, Field as Labelled, FormError, Icon, Panel, Seg, Sure } from '@kete/ui';
import { type FormEvent, useState } from 'react';
import type { ModelJ } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { live } from '../base/index.ts';
import { fits, lacks, SHAPES, shaped } from './fits.ts';
import { SortBy } from './my-look.tsx';
import { shownFields } from './shape.tsx';

const STEPS: Step[] = ['day', 'week', 'month', 'quarter', 'year'];
const MEASURES: Measure['of'][] = ['count', 'sum', 'average', 'min', 'max'];

/** Beside the view, that follows each choice at once. Nothing is kept until it is saved. */
export function Settings({
  view,
  model,
  own,
  known,
  busy,
  error,
  onChange,
  onOwn,
  onSave,
  onRemove,
  onClose,
}: {
  view: View;
  model: ModelJ;
  /** Only for oneself. */
  own: boolean;
  /** Already saved once. */
  known: boolean;
  busy: boolean;
  error: unknown;
  onChange(next: View): void;
  onOwn(own: boolean): void;
  onSave(): void;
  onRemove?: (() => void) | undefined;
  onClose(): void;
}) {
  const [removing, remove] = useState(false);
  const fields = live(model);
  const set = (patch: Partial<View>) => onChange({ ...view, ...patch });
  /** A part left empty leaves the view, rather than staying there undefined. */
  const role = (key: 'by' | 'start' | 'end' | 'cover', value: string) => {
    const next = { ...view };
    if (value) next[key] = value;
    else delete next[key];
    onChange(next);
  };
  const pick = (
    key: 'by' | 'start' | 'end' | 'cover',
    label: string,
    may: (f: Field) => boolean,
    none?: string,
  ) => (
    <Labelled label={label}>
      <select className="inp" value={view[key] ?? ''} onChange={(e) => role(key, e.target.value)}>
        {(none || !view[key]) && <option value="">{none ?? t('choose')}</option>}
        {fields.filter(may).map((f) => (
          <option key={f.key} value={f.key}>
            {f.label}
          </option>
        ))}
      </select>
    </Labelled>
  );
  const part = (at: 0 | 1, label: string) => {
    const now = view.parts[at];
    const dated = fields.find((f) => f.key === now?.by)?.kind === 'date';
    const change = (by: string, step?: Step) => {
      const next = [...view.parts];
      if (!by) next.splice(at, 1);
      else {
        const date = fields.find((f) => f.key === by)?.kind === 'date';
        next[at] = { by, ...(date ? { step: step ?? 'month' } : {}) };
      }
      set({ parts: next });
    };
    return (
      <>
        <Labelled label={label}>
          <select className="inp" value={now?.by ?? ''} onChange={(e) => change(e.target.value)}>
            {at === 1 && <option value="">{t('not_split')}</option>}
            {fields
              .filter((f) => fits.part(f) && f.key !== view.parts[at ? 0 : 1]?.by)
              .map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
          </select>
        </Labelled>
        {dated && now && (
          <Labelled label={t('step')}>
            <select
              className="inp"
              value={now.step ?? 'month'}
              onChange={(e) => change(now.by, e.target.value as Step)}
            >
              {STEPS.map((s) => (
                <option key={s} value={s}>
                  {t(`step_${s}`)}
                </option>
              ))}
            </select>
          </Labelled>
        )}
      </>
    );
  };
  const counts = view.shape === 'chart' || view.shape === 'number';
  const shown = view.fields.length ? view.fields : shownFields(view, fields).map((f) => f.key);
  const save = (e: FormEvent) => {
    e.preventDefault();
    onSave();
  };
  return (
    <Panel title={t(known ? 'view_settings' : 'new_view')} onClose={onClose}>
      <form className="ed" onSubmit={save}>
        <Labelled label={t('called')}>
          <input
            className="inp"
            required
            maxLength={60}
            placeholder={t('view_name_ex')}
            value={view.name}
            onChange={(e) => set({ name: e.target.value })}
          />
        </Labelled>
        <fieldset className="shps">
          <legend>{t('shape')}</legend>
          {SHAPES.map(([shape, icon]) => {
            const miss = lacks(shape, fields);
            return (
              <button
                key={shape}
                type="button"
                className={shape === view.shape ? 'on' : ''}
                aria-pressed={shape === view.shape}
                disabled={!!miss}
                title={miss && t(`lacks_${miss}`)}
                onClick={() => onChange(shaped(view, shape, fields))}
              >
                <Icon name={icon} size={18} />
                <span>{t(`shape_${shape}`)}</span>
              </button>
            );
          })}
        </fieldset>
        {SHAPES.some(([s]) => lacks(s, fields)) && (
          <p className="tx">
            {[...new Set(SHAPES.flatMap(([s]) => lacks(s, fields) ?? []))]
              .map((miss) => t(`lacks_${miss}`))
              .join(' ')}
          </p>
        )}
        {view.shape === 'columns' && pick('by', t('columns_by'), fits.by)}
        {view.shape === 'calendar' && pick('start', t('day_by'), fits.date)}
        {view.shape === 'timeline' && (
          <>
            {pick('start', t('starts'), fits.date)}
            {pick('end', t('ends'), fits.date, t('no_end'))}
          </>
        )}
        {view.shape === 'gallery' && pick('cover', t('cover'), fits.cover, t('no_cover'))}
        {counts && (
          <>
            <Labelled label={t('measure')}>
              <select
                className="inp"
                value={`${view.measure.of}:${view.measure.field ?? ''}`}
                onChange={(e) => {
                  const [of = 'count', field] = e.target.value.split(':');
                  set({ measure: { of: of as Measure['of'], ...(field ? { field } : {}) } });
                }}
              >
                {MEASURES.flatMap((of) =>
                  of === 'count'
                    ? [
                        <option key="count" value="count:">
                          {t('of_count')}
                        </option>,
                      ]
                    : fields
                        .filter((f) => fits.measure(f, of))
                        .map((f) => (
                          <option key={`${of}:${f.key}`} value={`${of}:${f.key}`}>
                            {t(`of_${of}`, { field: f.label })}
                          </option>
                        )),
                )}
              </select>
            </Labelled>
            {view.shape === 'chart' && (
              <>
                {part(0, t('shared_by'))}
                {part(1, t('split_by'))}
                {fields.find((f) => f.key === view.parts[0]?.by)?.kind === 'date' && (
                  <div className="fd">
                    <span>{t('drawn_as')}</span>
                    <Seg
                      name={t('drawn_as')}
                      value={view.draw}
                      onChange={(draw) => set({ draw })}
                      options={[
                        ['bars', t('draw_bars')],
                        ['line', t('draw_line')],
                      ]}
                    />
                  </div>
                )}
              </>
            )}
          </>
        )}
        {!counts && view.shape !== 'timeline' && (
          <fieldset className="opts flds">
            <legend>{t('fields_shown')}</legend>
            {fields
              .filter((f) => f.key !== 'title')
              .map((f) => (
                <label key={f.key}>
                  <input
                    type="checkbox"
                    checked={shown.includes(f.key)}
                    onChange={(e) =>
                      set({
                        fields: e.target.checked
                          ? [...shown, f.key]
                          : shown.filter((k) => k !== f.key),
                      })
                    }
                  />
                  {f.label}
                </label>
              ))}
          </fieldset>
        )}
        {['list', 'table', 'columns', 'gallery'].includes(view.shape) && (
          <SortBy fields={fields} order={view.order} onChange={(order) => set({ order })} />
        )}
        <div className="fd">
          <span>{t('for_whom')}</span>
          <Seg
            name={t('for_whom')}
            value={own ? 'me' : 'all'}
            onChange={(who) => onOwn(who === 'me')}
            options={[
              ['all', t('for_all')],
              ['me', t('for_me')],
            ]}
          />
        </div>
        <FormError error={error} />
        <div className="row">
          <Button type="submit" kind="pri" busy={busy}>
            {t('save')}
          </Button>
          {onRemove && (
            <Button kind="gh" className="end" onClick={() => remove(true)}>
              {t('delete')}
            </Button>
          )}
        </div>
      </form>
      {removing && onRemove && (
        <Sure
          title={t('delete_view', { name: view.name })}
          text={t('delete_view_tip')}
          action={t('delete')}
          onClose={() => remove(false)}
          onYes={onRemove}
        />
      )}
    </Panel>
  );
}
