// How one likes to read a list: its order and its columns. Nobody else's screen changes.
import type { Field } from '@kete/base';
import { type Order, sorts } from '@kete/displays';
import type { View } from '@kete/views';
import { Button, Dialog, IconButton, Seg, tell } from '@kete/ui';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { call, client, useCompany, useRead } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { shownFields } from './shape.tsx';

export interface Look {
  order?: Order;
  fields?: string[];
}
type Looks = Record<string, Look>;

/** Theirs, in this place; shown at once, and the same on any other screen of theirs. */
export function useLook(place: string) {
  const { id, path } = useCompany();
  const key = [id, 'looks'];
  const { data, isPending } = useRead<Looks>(['looks'], '/looks');
  const put = useMutation({
    mutationFn: (look: Look | null) => call('PUT', `${path}/looks`, { place, look }),
    // One after the other: the last said is the one that stays.
    scope: { id: `looks:${id}` },
    onError: (error) => {
      tell(error);
      void client.invalidateQueries({ queryKey: key });
    },
  });
  // At once, before what was read is told: a box that waits looks as if it had refused.
  const [said, say] = useState<Look | null>();
  const set = (look: Look | null) => {
    say(look);
    void client.cancelQueries({ queryKey: key });
    client.setQueryData<Looks>(key, (all = {}) => {
      const rest = Object.fromEntries(Object.entries(all).filter(([k]) => k !== place));
      return look ? { ...rest, [place]: look } : rest;
    });
    put.mutate(look, { onSettled: () => say(undefined) });
  };
  const look = said === undefined ? data?.[place] : said;
  return { look: look ?? {}, waiting: isPending, set };
}

/** The view as they like it. What is gone since is left out. */
export function seenWith(view: View, look: Look, fields: Field[]): View {
  const has = (key: string) => fields.some((f) => f.key === key);
  const chosen = view.shape === 'table' ? (look.fields?.filter(has) ?? []) : [];
  const { order } = look;
  return {
    ...view,
    ...(order && (order.by === 'created' || has(order.by)) && { order }),
    ...(chosen.length && { fields: chosen }),
  };
}
/** Once up, once down, and then as it was. */
export const turned = (look: Look, next: Order): Look => {
  const { order, ...rest } = look;
  return order?.by === next.by && order.down ? rest : { ...rest, order: next };
};

export function SortBy({
  fields,
  order,
  onChange,
}: {
  fields: Field[];
  order: Order | undefined;
  onChange(next: Order): void;
}) {
  const { by, down } = order ?? { by: 'created', down: true };
  return (
    <div className="fd">
      <span>{t('sort_by')}</span>
      <div className="row">
        <select
          className="inp"
          aria-label={t('sort_by')}
          value={by}
          onChange={(e) => onChange({ by: e.target.value, down })}
        >
          <option value="created">{t('sort_created')}</option>
          {fields.filter(sorts).map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
        </select>
        <Seg
          name={t('sort_way')}
          value={down ? 'down' : 'up'}
          onChange={(way) => onChange({ by, down: way === 'down' })}
          options={[
            ['up', t('sort_up')],
            ['down', t('sort_down')],
          ]}
        />
      </div>
    </div>
  );
}

export function MyLook({
  view,
  look,
  fields,
  onChange,
  onClose,
}: {
  /** As it is for everyone. */
  view: View;
  look: Look;
  fields: Field[];
  onChange(next: Look | null): void;
  onClose(): void;
}) {
  const seen = seenWith(view, look, fields);
  const on = shownFields(seen, fields).filter((f) => f.key !== 'title');
  const all = [...on, ...fields.filter((f) => f.key !== 'title' && !on.includes(f))];
  const columns = (next: Field[]) => onChange({ ...look, fields: next.map((f) => f.key) });
  return (
    <Dialog title={t('my_look')} onClose={onClose}>
      <div className="ed">
        <SortBy
          fields={fields}
          order={seen.order}
          onChange={(order) => onChange({ ...look, order })}
        />
        {view.shape === 'table' && all.length > 0 && (
          <div className="fd">
            <span id="my-columns">{t('columns_shown')}</span>
            <ul className="lines cols1" aria-labelledby="my-columns">
              {all.map((f) => {
                const at = on.indexOf(f);
                return (
                  <li key={f.key} className="line">
                    <label>
                      <input
                        type="checkbox"
                        checked={at >= 0}
                        // The name alone would not be a table.
                        disabled={at >= 0 && on.length === 1}
                        onChange={() => columns(at >= 0 ? on.filter((x) => x !== f) : [...on, f])}
                      />
                      <b>{f.label}</b>
                    </label>
                    {at > 0 && (
                      <IconButton
                        icon="up"
                        name={t('move_up_named', { name: f.label })}
                        onClick={() => columns(on.with(at, on[at - 1]!).with(at - 1, f))}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <p className="tx">{t('my_look_tip')}</p>
        <div className="row">
          <Button kind="pri" onClick={onClose}>
            {t('arranged')}
          </Button>
          {(look.order || look.fields) && (
            <Button kind="gh" onClick={() => onChange(null)}>
              {t('as_at_first')}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
