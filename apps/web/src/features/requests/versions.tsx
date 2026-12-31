// A new version says what was asked of it, and what moved since the last.
import type { Field, Value } from '@kete/base';
import { Icon } from '@kete/ui';
import { type AskJ, useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { fieldLabel, Shown } from '../base/index.ts';
import { type Body, isTool, type Kept } from './body.ts';
import { type Bit, movedEffects, type MovedValue, movedValues, toolValues } from './moved.ts';

const beforeOf = (ask: AskJ) =>
  ['action', 'change', 'result'].includes(ask.kind) ? (ask.body as Body).before : undefined;
/** Undefined as long as there is only one. */
export const versionOf = (ask: AskJ) => {
  const before = beforeOf(ask);
  if (before) return before.version + 1;
  return (ask.answer as Kept | null)?.next ? 1 : undefined;
};

const Bits = ({ bits }: { bits: Bit[] }) =>
  bits.map(({ how, text }, i) => (
    <p key={i} className="bit">
      <i aria-hidden>{how === 'out' ? '−' : '+'}</i>
      {how === 'out' ? <del>{text}</del> : <ins>{text}</ins>}
    </p>
  ));

function Moved({ values, fields, own }: { values: MovedValue[]; fields: Field[]; own: boolean }) {
  const one = (field: Field | undefined, value: Value | undefined) =>
    field ? <Shown field={field} value={value} plain={own} brief /> : String(value ?? '');
  return (
    <dl className="vals">
      {values.map(({ key, was, now, bits }) => {
        const field = fields.find((f) => f.key === key);
        return (
          <div key={key}>
            <dt>{field ? fieldLabel(field, own) : key.replaceAll('_', ' ')}</dt>
            <dd>
              {bits?.length ? (
                <Bits bits={bits} />
              ) : (
                <>
                  {was !== undefined && (
                    <>
                      <del>{one(field, was)}</del>
                      <Icon name="arrow" size={13} />
                    </>
                  )}
                  {one(field, now)}
                </>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function Version({ ask }: { ask: AskJ }) {
  const { data: models } = useModels();
  const body = ask.body as Body;
  const before = beforeOf(ask);
  if (!before) return null;
  const tool = isTool(body);
  const fields = tool ? [] : (body.fields ?? []);
  const values = tool
    ? movedValues(toolValues(before.values), toolValues(body.values))
    : movedValues(
        before.values,
        body.values,
        fields.map((f) => f.key),
      );
  const effects = movedEffects(before.effects, body.effects);
  const own = ask.kind === 'action';
  return (
    <section className="ver" aria-label={t('nth_version', { n: before.version + 1 })}>
      <p>{t('you_asked', { wish: before.wish })}</p>
      {values.length || effects.length ? (
        <details open>
          <summary>{t('what_moved')}</summary>
          {values.length > 0 && <Moved values={values} fields={fields} own={own} />}
          {effects.map((e, i) => (
            <div key={i}>
              {e.values.length > 0 && (
                <Moved
                  values={e.values}
                  fields={models?.find((m) => m.id === e.model)?.fields ?? []}
                  own={false}
                />
              )}
              {e.named && <p>{t('named_now', { was: e.named[0], now: e.named[1] })}</p>}
              {e.other && <p>{t('moved_unseen')}</p>}
              {e.more.length > 0 && <p>{t('fields_added', { list: e.more.join(', ') })}</p>}
              {e.less.length > 0 && <p>{t('fields_gone', { list: e.less.join(', ') })}</p>}
            </div>
          ))}
        </details>
      ) : (
        <p>{t('moved_nothing')}</p>
      )}
    </section>
  );
}
