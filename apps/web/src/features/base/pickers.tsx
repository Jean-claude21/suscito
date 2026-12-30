// The small choices a field is set with.
import { Button, Field, IconButton } from '@kete/ui';
import { t } from '../../i18n/index.ts';
import { useModels } from '../../shared/api.ts';
import type { ColumnDraft, Draft } from './drafts.ts';
import {
  Among,
  beginGather,
  type Counting,
  GatherPick,
  type Gathering,
  useSources,
} from './gather-pick.tsx';
import { currencies, takes } from './kinds.ts';

export function CurrencyPick({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange(next: string): void;
}) {
  return (
    <Field label={t('currency')}>
      <select className="inp" value={value ?? 'EUR'} onChange={(e) => onChange(e.target.value)}>
        {currencies().map(([code, name]) => (
          <option key={code} value={code}>
            {name} ({code})
          </option>
        ))}
      </select>
    </Field>
  );
}

type Counted = { id: string; label: string };
const DOES = ['multiply', 'add', 'subtract'] as const;
type Operation = { do: (typeof DOES)[number]; of: (string | number)[] };
type Sum = { sum: string; of: string };
type Share = { share: string; by: string };
type Any = Operation | Sum | Gathering | Share;
const NONE: Counted[] = [];

/** How a number is worked out: from others beside it, from a column of lines, or from other records. */
export function CalcPick({
  calc,
  among,
  lines = [],
  here,
  counting,
  wholes = NONE,
  onChange,
}: {
  calc: Any | undefined;
  /** What it may read. */
  among: Counted[];
  lines?: Extract<Draft, { kind: 'lines' }>[];
  /** Of a field: the table it is in, once that is kept. Others may lead to it. */
  here?: string | undefined;
  counting: Counting;
  /** Of a column: the amounts beside the lines, that it may take a part of. */
  wholes?: Counted[];
  onChange(next: Any | undefined): void;
}) {
  const sums = lines.flatMap((l) =>
    l.columns
      .filter((c) => c.kind === 'number' || c.kind === 'money')
      .map((c) => ({
        id: `${l.id} ${c.id}`,
        sum: l.id,
        of: c.id,
        name: `${l.label} · ${c.label}`,
      })),
  );
  const sources = useSources(here, counting);
  const summed = calc && 'sum' in calc ? calc : undefined;
  const op = calc && 'do' in calc ? calc : undefined;
  const brought = calc && 'gather' in calc ? calc : undefined;
  const part = calc && 'share' in calc ? calc : undefined;
  const how = summed ? 'sum' : brought ? 'gather' : part ? 'share' : (op?.do ?? '');
  const set = (i: number, part: string | number | undefined) =>
    onChange({
      ...op!,
      of: part === undefined ? op!.of.filter((_, n) => n !== i) : op!.of.with(i, part),
    });
  if (!among.length && !sums.length && !sources.length && !calc)
    return <p className="tx">{t('calc_nothing')}</p>;
  return (
    <div className="calc" role="group" aria-label={t('calc')}>
      <Field label={t('calc')}>
        <select
          className="inp"
          value={how}
          onChange={(e) => {
            const next = e.target.value;
            if (!next) return onChange(undefined);
            if (next === 'sum') return onChange({ sum: sums[0]!.sum, of: sums[0]!.of });
            if (next === 'gather') return onChange({ gather: [beginGather(sources[0]!)] });
            if (next === 'share') return onChange({ share: wholes[0]!.id, by: among[0]!.id });
            const first = among.slice(0, 2).map((a) => a.id);
            onChange({ do: next as Operation['do'], of: op?.of ?? first });
          }}
        >
          <option value="">{t('calc_none')}</option>
          {(among.length > 0 || op) &&
            DOES.map((d) => (
              <option key={d} value={d}>
                {t(`calc_${d}`)}
              </option>
            ))}
          {(sums.length > 0 || summed) && <option value="sum">{t('calc_sum')}</option>}
          {((wholes.length > 0 && among.length > 0) || part) && (
            <option value="share">{t('calc_share')}</option>
          )}
          {(sources.length > 0 || brought) && <option value="gather">{t('calc_gather')}</option>}
        </select>
      </Field>
      {summed && (
        <Field label={t('calc_column')}>
          <select
            className="inp"
            value={`${summed.sum} ${summed.of}`}
            onChange={(e) => {
              const to = sums.find((s) => s.id === e.target.value)!;
              onChange({ sum: to.sum, of: to.of });
            }}
          >
            {sums.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {brought && (
        <GatherPick
          gather={brought.gather}
          sources={sources}
          counting={counting}
          onChange={(gather) => onChange({ gather })}
        />
      )}
      {part && (
        <>
          <Among
            label={t('share_of')}
            all={wholes}
            value={part.share}
            onChange={(share) => onChange({ ...part, share })}
          />
          <Among
            label={t('share_by')}
            help={t('share_tip')}
            all={among}
            value={part.by}
            onChange={(by) => onChange({ ...part, by })}
          />
        </>
      )}
      {op && (
        <div className="opnds">
          {op.of.map((part, i) => (
            <span key={i}>
              <i aria-hidden="true">{i ? { multiply: '×', add: '+', subtract: '−' }[op.do] : ''}</i>
              <select
                className="inp"
                aria-label={t('calc_part', { n: i + 1 })}
                value={typeof part === 'number' ? '#' : part}
                onChange={(e) => set(i, e.target.value === '#' ? 1 : e.target.value)}
              >
                {among.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
                <option value="#">{t('calc_number')}</option>
              </select>
              {typeof part === 'number' && (
                <input
                  className="inp"
                  type="number"
                  step="any"
                  required
                  aria-label={t('calc_number')}
                  defaultValue={part}
                  onChange={(e) =>
                    Number.isFinite(e.target.valueAsNumber) && set(i, e.target.valueAsNumber)
                  }
                />
              )}
              {op.of.length > 1 && (
                <IconButton
                  small
                  icon="x"
                  name={t('calc_part_remove', { n: i + 1 })}
                  onClick={() => set(i, undefined)}
                />
              )}
            </span>
          ))}
          {op.of.length < 8 && (
            <Button
              kind="gh"
              icon="plus"
              onClick={() => onChange({ ...op, of: [...op.of, among[0]?.id ?? 1] })}
            >
              {t('calc_part_add')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** Which field of the record a link leads to is taken. */
export function PullPick({
  start,
  links,
  kind,
  target,
  onChange,
}: {
  start: { by: string; read: string };
  links: { id: string; label: string; model: string }[];
  kind: Draft['kind'] | ColumnDraft['kind'];
  /** Of a link: only one that leads to the same model can be taken. */
  target?: string | undefined;
  onChange(next: { by: string; read: string }): void;
}) {
  const { data: models = [] } = useModels();
  const from = models.find((m) => m.id === links.find((l) => l.id === start.by)?.model);
  const may =
    from?.fields.filter(
      (f) =>
        !f.archived && takes(kind, f.kind) && !(f.kind === 'link' && target && f.model !== target),
    ) ?? [];
  return (
    <>
      <Field label={t('start_by')}>
        <select
          className="inp"
          value={start.by}
          onChange={(e) => onChange({ by: e.target.value, read: '' })}
        >
          {links.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('start_read')} {...(!may.length && { help: t('start_read_none') })}>
        <select
          className="inp"
          required
          value={start.read}
          onChange={(e) => onChange({ ...start, read: e.target.value })}
        >
          <option value="">{t('choose')}</option>
          {may.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
        </select>
      </Field>
    </>
  );
}
