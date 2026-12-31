// What a step does when nobody holds it: which record, and where each value comes from.
import type { Field as ModelField, Value } from '@kete/base';
import { Field, IconButton, Seg } from '@kete/ui';
import type { Does, From } from '@kete/work';
import { t } from '../../i18n/index.ts';
import { type ModelJ, useCompany, useModels } from '../../shared/api.ts';
import type { Team } from '../../shared/team.tsx';
import { complete, Control, Filter, live, takes } from '../base/index.ts';

type Each = NonNullable<Extract<Does, { kind: 'make' }>['each']>;
/** What a result gives, by its name. */
export interface Told {
  fact: string;
  name: string;
  fields: ModelField[];
}

const isAlone = (f: ModelField) => f.kind === 'serial' || ('calc' in f && !!f.calc);
/** What a step may write: neither what is worked out, nor files. */
const written = (m: ModelJ | undefined) =>
  m ? live(m).filter((f) => !isAlone(f) && f.kind !== 'file') : [];
const oneLinks = (m: ModelJ | undefined) =>
  (m ? live(m) : []).flatMap((f) => (f.kind === 'link' && !f.multiple ? [f] : []));
const holds = (to: ModelField, from: { kind: ModelField['kind']; model?: string }) =>
  takes(to.kind, from.kind) &&
  (to.kind !== 'link' || from.kind !== 'link' || to.model === from.model);
const isMissing = (f: ModelField, does: Does) =>
  f.required && !f.show && !('start' in f && f.start) && !does.values[f.key];

/** The record a step writes on, whatever it does. */
export const targetOf = (does: Does, source: ModelJ | undefined, models: ModelJ[]) => {
  if (does.kind === 'make') return models.find((m) => m.id === does.model);
  if (does.by === undefined) return source;
  const link = oneLinks(source).find((f) => f.key === does.by);
  return models.find((m) => m.id === link?.model);
};
/** Whether it can be kept: everything is chosen, and nothing the table asks for is left out. */
export const isDone = (does: Does, source: ModelJ | undefined, models: ModelJ[]) => {
  const target = targetOf(does, source, models);
  if (!target || !does.who) return false;
  const values = Object.values(does.values);
  if (values.some((v) => 'value' in v && v.value === '')) return false;
  if (does.kind === 'change') return values.length > 0;
  return does.agree || !written(target).some((f) => isMissing(f, does));
};
/** What is half chosen asks nothing: it is not kept. */
export const settled = (does: Does): Does =>
  does.kind === 'make' && does.each
    ? { ...does, each: { ...does.each, where: does.each.where.filter(complete) } }
    : does;

/** What goes without saying: the same fields, and the link back. */
function guess(target: ModelJ, source: ModelJ | undefined): Does['values'] {
  if (!source) return {};
  const from = live(source);
  const values: Does['values'] = {};
  for (const f of written(target)) {
    const same = from.find((o) => o.key === f.key && o.kind === f.kind);
    if (f.kind === 'link' && f.model === source.id && !f.multiple) values[f.key] = { self: true };
    else if (same && holds(f, same) && f.kind !== 'choice' && f.kind !== 'date')
      values[f.key] = { read: same.key };
  }
  return values;
}

export const newDoes = (source: ModelJ | undefined, models: ModelJ[], who: string): Does => {
  const others = models.filter((m) => m.id !== source?.id);
  // One that leads back to where it starts most often follows it.
  const target =
    others.find((m) => oneLinks(m).some((f) => f.model === source?.id)) ?? others[0] ?? models[0]!;
  return {
    kind: 'make',
    model: target.id,
    values: guess(target, source),
    who,
    agree: false,
    again: false,
  };
};

export function Doing({
  does,
  source,
  told,
  team,
  onChange,
}: {
  does: Does;
  /** The table of the record it starts from. None when it starts from no record. */
  source: ModelJ | undefined;
  told: Told[];
  team: Team;
  onChange(next: Does): void;
}) {
  const { me } = useCompany();
  const { data: models = [] } = useModels();
  const target = targetOf(does, source, models);
  const links = oneLinks(source).filter((f) => models.some((m) => m.id === f.model));
  const each = does.kind === 'make' ? does.each : undefined;
  const lined = [
    ...(source ? [{ by: undefined, of: source, name: source.name }] : []),
    ...links.map((l) => ({
      by: l.key,
      of: models.find((m) => m.id === l.model)!,
      name: `${source!.name}, ${l.label}`,
    })),
  ].flatMap(({ by, of, name }) =>
    live(of).flatMap((f) =>
      f.kind === 'lines'
        ? [{ id: `${by ?? ''}/${f.key}`, by, field: f, name: `${f.label} (${name})` }]
        : [],
    ),
  );
  const line = lined.find((l) => l.id === `${each?.by ?? ''}/${each?.lines}`);
  const columns = (line?.field.columns ?? []) as unknown as ModelField[];
  const put = (key: string, from: From | undefined) => {
    const { [key]: _, ...rest } = does.values;
    onChange({ ...does, values: from ? { ...rest, [key]: from } : rest });
  };
  const all = written(target);
  const shown = all.filter(
    (f) => does.values[f.key] || (does.kind === 'make' && isMissing(f, does)),
  );
  const free = all.filter((f) => !shown.includes(f));
  return (
    <>
      <div className="q">
        <h2>{t('what_is_done')}</h2>
        <Seg
          name={t('what_is_done')}
          value={does.kind}
          onChange={(kind) => {
            const { who, agree } = does;
            if (kind === 'make') onChange({ ...newDoes(source, models, who), agree });
            else onChange({ kind, who, agree, values: {} });
          }}
          options={[
            ['make', t('makes_record')],
            ['change', t('changes_record')],
          ]}
        />
        {does.kind === 'make' ? (
          <Field label={t('in_which_table')}>
            <select
              className="inp"
              value={target?.id ?? ''}
              onChange={(e) => {
                const next = models.find((m) => m.id === e.target.value)!;
                onChange({ ...does, model: next.id, values: guess(next, source) });
              }}
            >
              {!target && <option value="">{t('model_gone')}</option>}
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </Field>
        ) : source ? (
          <Field label={t('which_record')}>
            <select
              className="inp"
              value={does.by ?? ''}
              onChange={(e) => {
                const { by: _, ...bare } = does;
                onChange({ ...bare, values: {}, ...(e.target.value && { by: e.target.value }) });
              }}
            >
              <option value="">{t('this_record', { model: source.name })}</option>
              {links.map((l) => (
                <option key={l.key} value={l.key}>
                  {t('its_link', { field: l.label })}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <p className="bad">{t('error_step_no_record')}</p>
        )}
        {does.kind === 'make' && lined.length > 0 && (
          <Field label={t('how_many_made')}>
            <select
              className="inp"
              value={line?.id ?? ''}
              onChange={(e) => {
                const { each: _, ...bare } = does;
                const next = lined.find((l) => l.id === e.target.value);
                const values = Object.fromEntries(
                  Object.entries(does.values).filter(([, v]) => !('column' in v)),
                );
                const one: Each | undefined = next && {
                  lines: next.field.key,
                  ...(next.by && { by: next.by }),
                  where: [],
                };
                onChange({ ...bare, values, ...(one && { each: one }) });
              }}
            >
              <option value="">{t('only_one')}</option>
              {lined.map((l) => (
                <option key={l.id} value={l.id}>
                  {t('one_per_line', { lines: l.name })}
                </option>
              ))}
            </select>
          </Field>
        )}
        {each && line && (
          <Filter
            name={t('which_lines')}
            fields={columns}
            where={each.where}
            most={5}
            impersonal
            onChange={(where) => onChange({ ...does, each: { ...each, where } } as Does)}
          />
        )}
      </div>
      {target && (
        <div className="q">
          <h2>{t('what_is_written', { model: target.name })}</h2>
          <div className="frm">
            {shown.map((f) => (
              <Taken
                key={f.key}
                to={f}
                from={does.values[f.key]}
                source={source}
                links={links.flatMap((l) => {
                  const model = models.find((m) => m.id === l.model);
                  return model ? [{ key: l.key, label: l.label, model }] : [];
                })}
                told={told}
                columns={columns}
                onChange={(from) => put(f.key, from)}
              />
            ))}
          </div>
          {free.length > 0 && (
            <select
              className="inp"
              aria-label={t('fill_another')}
              value=""
              onChange={(e) => {
                const f = all.find((x) => x.key === e.target.value);
                if (f) put(f.key, begun(f, source));
              }}
            >
              <option value="">{t('fill_another')}</option>
              {free.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      <div className="q">
        <Field label={t('who_answers_for')} help={t('who_answers_for_tip')}>
          <select
            className="inp"
            required
            value={does.who}
            onChange={(e) => onChange({ ...does, who: e.target.value })}
          >
            {team.people
              .filter((p) => p.kind === 'person' && p.member.role !== 'reader')
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id === me.id ? t('me_named', { name: p.name }) : p.name}
                </option>
              ))}
          </select>
        </Field>
        <label className="yes">
          <input
            type="checkbox"
            checked={does.agree}
            onChange={(e) => onChange({ ...does, agree: e.target.checked })}
          />
          <span>
            {t('ask_them_first')}
            <i className="tx">{t('ask_them_first_tip')}</i>
          </span>
        </label>
        {does.kind === 'make' && source && (
          <label className="yes">
            <input
              type="checkbox"
              checked={does.again}
              onChange={(e) => onChange({ ...does, again: e.target.checked })}
            />
            <span>
              {t('made_each_time')}
              <i className="tx">{t('made_each_time_tip')}</i>
            </span>
          </label>
        )}
      </div>
    </>
  );
}

/** What a field most often takes, when one chooses to fill it. */
function begun(f: ModelField, source: ModelJ | undefined): From {
  if (f.kind === 'date') return { day: 0 };
  if (f.kind === 'link' && f.model === source?.id) return { self: true };
  const like = f.kind === 'choice' ? undefined : source && live(source).find((o) => holds(f, o));
  if (like) return { read: like.key };
  return {
    value: f.kind === 'choice' && !f.multiple ? f.options[0]! : f.kind === 'checkbox' ? true : '',
  };
}

const keyOf = (from: From | undefined) =>
  !from
    ? ''
    : 'value' in from
      ? 'value'
      : 'day' in from
        ? 'day'
        : 'self' in from
          ? 'self'
          : 'column' in from
            ? `column ${from.column}`
            : 'said' in from
              ? `said ${from.said} ${from.fact}`
              : `read ${from.read} ${from.by ?? ''}`.trim();
const fromKey = (key: string): From | undefined => {
  const [what, name = '', of = ''] = key.split(' ');
  switch (what) {
    case 'value':
      return { value: '' };
    case 'day':
      return { day: 0 };
    case 'self':
      return { self: true };
    case 'column':
      return { column: name };
    case 'said':
      return { said: name, fact: of };
    case 'read':
      return { read: name, ...(of && { by: of }) };
  }
  return undefined;
};

/** One field, and where its value is taken. */
function Taken({
  to,
  from,
  source,
  links,
  told,
  columns,
  onChange,
}: {
  to: ModelField;
  from: From | undefined;
  source: ModelJ | undefined;
  links: { key: string; label: string; model: ModelJ }[];
  told: Told[];
  columns: ModelField[];
  onChange(from: From | undefined): void;
}) {
  const group = (name: string, list: { id: string; label: string }[]) =>
    list.length > 0 && (
      <optgroup key={name} label={name}>
        {list.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </optgroup>
    );
  const like = (list: ModelField[], id: (f: ModelField) => string) =>
    list.filter((f) => holds(to, f)).map((f) => ({ id: id(f), label: f.label }));
  const literal =
    from && 'value' in from ? (from.value === '' ? undefined : from.value) : undefined;
  const named = `v-${to.key}`;
  return (
    <div className="tkn">
      <b id={named}>{to.label}</b>
      <select
        className="inp"
        aria-labelledby={named}
        required
        value={keyOf(from)}
        onChange={(e) => onChange(fromKey(e.target.value))}
      >
        {!from && <option value="">{t('to_choose')}</option>}
        {group(
          t('lines_columns'),
          like(columns, (f) => `column ${f.key}`),
        )}
        {source && (
          <optgroup label={t('on_the_record', { model: source.name })}>
            {to.kind === 'link' && to.model === source.id && (
              <option value="self">{t('the_record_itself')}</option>
            )}
            {like(live(source), (f) => `read ${f.key}`).map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </optgroup>
        )}
        {links.map((l) =>
          group(
            t('on_its_link', { field: l.label }),
            like(live(l.model), (f) => `read ${f.key} ${l.key}`),
          ),
        )}
        {told.map((r) =>
          group(
            t('in_the_result', { name: r.name }),
            like(r.fields, (f) => `said ${f.key} ${r.fact}`),
          ),
        )}
        {to.kind === 'date' && <option value="day">{t('that_day')}</option>}
        {to.kind !== 'lines' && <option value="value">{t('always_the_same')}</option>}
      </select>
      <IconButton
        icon="x"
        name={t('leave_empty', { field: to.label })}
        onClick={() => onChange(undefined)}
      />
      {from && 'day' in from && (
        <span className="unit">
          <input
            className="inp"
            type="number"
            min={-3660}
            max={3660}
            aria-label={t('days_later')}
            value={from.day}
            onChange={(e) => onChange({ day: Math.round(e.target.valueAsNumber || 0) })}
          />
          {t('days_later')}
        </span>
      )}
      {from && 'value' in from && (
        <Control
          name={t('value_of', { field: to.label })}
          field={{ ...to, required: false }}
          value={
            to.kind === 'money' && typeof literal === 'number'
              ? { amount: String(literal), currency: to.currency }
              : (literal as Value | undefined)
          }
          onChange={(v) =>
            onChange({
              value:
                v === undefined
                  ? ''
                  : typeof v === 'object' && 'amount' in v
                    ? Number(v.amount)
                    : (v as string),
            })
          }
        />
      )}
    </div>
  );
}
