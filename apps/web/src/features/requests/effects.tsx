// What a change would do, or did, in words.
import type { Effect, Field, Value } from '@kete/base';
import { Icon } from '@kete/ui';
import { type Json, useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Shown } from '../base/index.ts';

/** What a change of a model asks of its records from now on, or no longer does. */
function Terms({
  before,
  after,
}: Pick<Json<Extract<Effect, { on: 'model' }>>, 'before' | 'after'>) {
  const unique = (s: typeof after) =>
    s?.fields.filter((f) => !f.archived && 'unique' in f && f.unique).map((f) => f.label) ?? [];
  const rules = (s: typeof after) => new Map(s?.rules?.map((r) => [JSON.stringify(r), r.name]));
  const less = (all: string[], those: string[]) => all.filter((x) => !those.includes(x));
  const [was, is] = [rules(before), rules(after)];
  const is_ = (s: typeof after) => s?.freeze?.at.join(', ') ?? '';
  const said = [
    ['fields_unique', less(unique(after), unique(before))],
    ['fields_not_unique', after ? less(unique(before), unique(after)) : []],
    ['rules_added', [...is].filter(([key]) => !was.has(key)).map(([, name]) => name)],
    ['freeze_on', is_(after) && is_(after) !== is_(before) ? [is_(after)] : []],
    ['freeze_off', after && before?.freeze && !after.freeze ? [before.name] : []],
    ['rules_gone', after ? [...was].filter(([key]) => !is.has(key)).map(([, name]) => name) : []],
  ] as const;
  return said.map(
    ([key, list]) => list.length > 0 && <p key={key}>{t(key, { list: list.join(' ; ') })}</p>,
  );
}

/** What a change does to the base, field by field. */
export function Effects({ effects, reason }: { effects: Json<Effect>[]; reason?: string }) {
  const { data: models } = useModels();
  return (
    <>
      {reason && <p>{reason}</p>}
      {effects.map((e, i) => {
        if (e.on === 'model') {
          const state = e.after ?? e.before;
          const old = new Set(e.before?.fields.filter((f) => !f.archived).map((f) => f.key));
          const now = new Set(e.after?.fields.filter((f) => !f.archived).map((f) => f.key));
          const added = e.after?.fields.filter((f) => !f.archived && !old.has(f.key)) ?? [];
          const gone = e.after
            ? (e.before?.fields.filter((f) => !f.archived && !now.has(f.key)) ?? [])
            : [];
          return (
            <div key={i} className="fx1">
              <h4>
                {t(!e.before ? 'model_made' : !e.after ? 'model_gone' : 'model_changed', {
                  name: state?.name ?? '',
                })}
              </h4>
              {added.length > 0 && (
                <p>{t('fields_added', { list: added.map((f) => f.label).join(', ') })}</p>
              )}
              {gone.length > 0 && (
                <p>{t('fields_gone', { list: gone.map((f) => f.label).join(', ') })}</p>
              )}
              <Terms before={e.before} after={e.after} />
            </div>
          );
        }
        const model = models?.find((m) => m.id === e.model);
        const name = String(e.after?.values.title ?? e.before?.values.title ?? '');
        const keys = [
          ...new Set([
            ...Object.keys(e.before?.values ?? {}),
            ...Object.keys(e.after?.values ?? {}),
          ]),
        ].filter((k) => JSON.stringify(e.before?.values[k]) !== JSON.stringify(e.after?.values[k]));
        return (
          <div key={i} className="fx1">
            <h4>
              {t(!e.before ? 'record_made' : !e.after ? 'record_removed' : 'record_changed', {
                name,
              })}
              {model && <i> {model.name}</i>}
            </h4>
            {e.after && (
              <dl className="vals">
                {keys.map((k) => {
                  const field = model?.fields.find((f) => f.key === k) as Field | undefined;
                  if (!field) return null;
                  const before = e.before?.values[k] as Value | undefined;
                  return (
                    <div key={k}>
                      <dt>{field.label}</dt>
                      <dd>
                        {before !== undefined && (
                          <>
                            <del>
                              <Shown field={field} value={before} brief />
                            </del>
                            <Icon name="arrow" size={13} />
                          </>
                        )}
                        <Shown field={field} value={e.after!.values[k] as Value | undefined} />
                      </dd>
                    </div>
                  );
                })}
              </dl>
            )}
          </div>
        );
      })}
    </>
  );
}
