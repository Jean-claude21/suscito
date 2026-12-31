// A list to look for and open: the records on one side, the one open on the other.
import type { Field } from '@kete/base';
import { Lines, sayFigure } from '@kete/displays';
import type { View } from '@kete/views';
import { Button, Empty, Loading, Problem } from '@kete/ui';
import { type EntryJ, type ModelJ, useRecords, useSummary } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { live, RecordSheet } from '../base/index.ts';
import { asked, shownFields, type ShapeProps, useDraw } from './shape.tsx';

const isStep = (f: Field) => f.kind === 'choice' && !!f.step && !f.multiple;
const isAmount = (f: Field) => f.kind === 'money' && !('multiple' in f && f.multiple);

/** What stands at the end of a line, and what is said under its title. */
export function lineFields(view: View, fields: Field[]) {
  const chosen = view.fields.flatMap((key) => fields.find((f) => f.key === key) ?? []);
  const from = chosen.length ? chosen : fields;
  const amounts = from.filter(isAmount);
  const amount = amounts.find((f) => 'calc' in f && f.calc) ?? amounts[0];
  const end = [amount, from.find(isStep)].filter((f) => !!f);
  const under = (chosen.length ? chosen : shownFields({ ...view, shape: 'table' }, fields)).filter(
    (f) => !end.includes(f) && f.key !== 'title',
  );
  // Whose it is, then when: what one looks for a record by.
  const first = (f: Field) => (f.kind === 'link' ? 0 : f.kind === 'date' ? 1 : 2);
  return {
    end,
    under: chosen.length ? under : [...under].sort((a, b) => first(a) - first(b)).slice(0, 2),
  };
}

function useLines({ view, model, small }: Omit<ShapeProps, 'onPart'>) {
  const list = useRecords({ ...asked(view), ...(small ? { limit: 12 } : {}) });
  const rows: EntryJ[] = list.data?.pages.flatMap((p) => p.records) ?? [];
  return { list, rows, ...lineFields(view, live(model)) };
}

/** Alone, among others on a board. */
export function AsLines(props: ShapeProps) {
  const { list, rows, under, end } = useLines(props);
  const draw = useDraw();
  if (list.error) return <Problem error={list.error} retry={() => void list.refetch()} />;
  if (list.isPending) return <Loading />;
  if (!rows.length)
    return <Empty>{t(props.view.where.length ? 'nothing_found' : 'no_record')}</Empty>;
  return (
    <>
      <Lines
        name={props.view.name || props.model.name}
        {...{ rows, under, end, draw }}
        onOpen={props.onOpen}
        opened={props.opened}
      />
      {list.hasNextPage && !props.small && (
        <Button busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          {t('more_rows')}
        </Button>
      )}
    </>
  );
}

/** With the record beside, when there is room for both; else one after the other. */
export function ListAndRecord(
  props: Omit<ShapeProps, 'onPart'> & { onClose(): void; children: React.ReactNode },
) {
  const { view, model, opened, onOpen, onClose, children } = props;
  const { list, rows, under, end } = useLines(props);
  const draw = useDraw();
  const wide = matchMedia('(min-width: 1180px)').matches;
  const at = opened ?? (wide ? rows[0]?.id : undefined);
  return (
    <div className={`split1 ${opened ? 'has' : ''}`}>
      <div className="lst1">
        {children}
        {list.error ? (
          <Problem error={list.error} retry={() => void list.refetch()} />
        ) : list.isPending ? (
          <Loading />
        ) : rows.length ? (
          <>
            <Lines
              name={view.name || model.name}
              {...{ rows, under, end, draw }}
              onOpen={onOpen}
              opened={at}
            />
            <Foot view={view} model={model} />
            {list.hasNextPage && (
              <Button busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                {t('more_rows')}
              </Button>
            )}
          </>
        ) : (
          <Empty>{t(view.where.length ? 'nothing_found' : 'no_record')}</Empty>
        )}
      </div>
      <div className="det1">
        {at && <RecordSheet key={at} id={at} model={model} onClose={onClose} />}
      </div>
    </div>
  );
}

/** How many there are, and what they come to. */
export function Foot({ view, model }: { view: View; model: ModelJ }) {
  const amount = lineFields(view, live(model)).end.find(isAmount);
  const { data } = useSummary({
    model: model.id,
    where: view.where,
    measure: { of: 'count' },
  });
  const sum = useSummary(
    { model: model.id, where: view.where, measure: { of: 'sum', field: amount?.key ?? '' } },
    !!amount,
  );
  if (!data) return null;
  // Several currencies do not add up.
  const total =
    amount && sum.data && !sum.data.apart
      ? sayFigure(sum.data.total.value, { of: 'sum', field: amount.key }, amount)
      : undefined;
  return (
    <p className="tx lst1-n">
      {t('n_records', { n: data.total.count })}
      {total && `, ${total}`}
    </p>
  );
}
