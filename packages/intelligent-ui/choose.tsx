import type { Given, PieceOf } from '@kete/pieces';
import { Button, clock, Icon, IconButton } from '@kete/ui';
import { useId, useState } from 'react';
import { t } from './texts.ts';

/** Options, each with what it means. */
export function Choices({
  piece,
  version,
  onChange,
  picture,
}: {
  piece: PieceOf<'choices'>;
  version: Given['choices'];
  onChange?: ((next: Given['choices']) => void) | undefined;
  picture(file: string): string;
}) {
  const id = useId();
  const all = onChange ? piece.options : piece.options.filter((o) => version.includes(o.label));
  const pictures = all.some((o) => o.picture);
  return (
    <div
      className={`pi-o ${pictures ? 'pics' : ''}`}
      role={piece.multiple || !onChange ? 'group' : 'radiogroup'}
      aria-label={piece.title ?? t('pick_one')}
    >
      {all.map((o) => {
        const inside = (
          <>
            {o.picture && <img src={picture(o.picture)} alt="" loading="lazy" />}
            <span>
              <b>{o.label}</b>
              {o.detail && <i>{o.detail}</i>}
            </span>
          </>
        );
        if (!onChange)
          return (
            <div key={o.label} className="on">
              <Icon name="check" size={15} />
              {inside}
            </div>
          );
        const on = version.includes(o.label);
        return (
          <label key={o.label} className={on ? 'on' : ''}>
            <input
              type={piece.multiple ? 'checkbox' : 'radio'}
              name={id}
              checked={on}
              onChange={() =>
                onChange(
                  !piece.multiple
                    ? [o.label]
                    : on
                      ? version.filter((l) => l !== o.label)
                      : [...version, o.label],
                )
              }
            />
            {inside}
          </label>
        );
      })}
    </div>
  );
}

const day = (moment: string) =>
  new Date(`${moment.slice(0, 10)}T12:00`).toLocaleDateString(document.documentElement.lang, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
type Slot = PieceOf<'slots'>['slots'][number];
const hours = ({ from, to }: Slot) => {
  if (!from.includes('T')) return '';
  const end = to?.startsWith(from.slice(0, 10)) && to.includes('T') ? ` – ${clock(to)}` : '';
  return `${clock(from)}${end}`;
};
/** Moments, day by day. */
export function Slots({
  piece,
  version,
  onChange,
}: {
  piece: PieceOf<'slots'>;
  version: string;
  onChange?: ((next: string) => void) | undefined;
}) {
  const days = [...new Set(piece.slots.map((s) => s.from.slice(0, 10)))]
    .sort()
    .map((day) => [day, piece.slots.filter((s) => s.from.startsWith(day))] as const);
  if (!onChange)
    return (
      <>
        {piece.slots.map((s) => (
          <p key={s.from}>
            <b>{[day(s.from), hours(s)].filter(Boolean).join(', ')}</b>
            {s.note && <span className="tx"> {s.note}</span>}
          </p>
        ))}
      </>
    );
  return (
    <div className="pi-s">
      {days.map(([key, slots]) => (
        <div key={key} role="group" aria-label={day(key)}>
          <span>{day(key)}</span>
          <div className="row">
            {slots.map((s) => (
              <button
                key={s.from}
                type="button"
                className={`btn ${version === s.from ? 'on' : ''}`}
                aria-pressed={version === s.from}
                onClick={() => onChange(s.from)}
              >
                {hours(s) || day(s.from)}
                {s.note && <i>{s.note}</i>}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** A plan: what is to be done, in its order. */
export function Steps({
  piece,
  version,
  onChange,
}: {
  piece: PieceOf<'steps'>;
  version: string[];
  onChange?: ((next: string[]) => void) | undefined;
}) {
  const [more, setMore] = useState('');
  const known = (label: string) => piece.steps.find((s) => s.label === label);
  const move = (i: number, by: number) => {
    const next = [...version];
    next.splice(i + by, 0, ...next.splice(i, 1));
    onChange!(next);
  };
  const add = () => {
    const label = more.trim();
    if (label && !version.includes(label)) onChange!([...version, label]);
    setMore('');
  };
  return (
    <>
      <ol className="pi-p">
        {version.map((label, i) => {
          const step = known(label);
          const state = step?.state;
          return (
            <li key={label} className={state ?? ''}>
              <span className="pi-i">
                {state === 'done' ? <Icon name="check" size={13} /> : i + 1}
              </span>
              <span>
                {label}
                {state && state !== 'todo' && (
                  <em className="sr"> {t(state === 'done' ? 'step_done' : 'step_doing')}</em>
                )}
                {step?.detail && <i>{step.detail}</i>}
              </span>
              {onChange && (
                <span className="pi-b">
                  <IconButton
                    small
                    icon="up"
                    name={t('step_up', { name: label })}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  />
                  <IconButton
                    small
                    icon="down"
                    name={t('step_down', { name: label })}
                    disabled={i === version.length - 1}
                    onClick={() => move(i, 1)}
                  />
                  <IconButton
                    small
                    icon="x"
                    name={t('step_out', { name: label })}
                    disabled={version.length === 1}
                    onClick={() => onChange(version.filter((l) => l !== label))}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {onChange && (
        <div className="pi-n">
          <input
            className="inp"
            value={more}
            maxLength={200}
            aria-label={t('step_new')}
            placeholder={t('step_new')}
            onChange={(e) => setMore(e.target.value)}
            onKeyDown={(e) => {
              // Enter adds the step; it does not send the whole.
              if (e.key !== 'Enter') return;
              e.preventDefault();
              add();
            }}
          />
          <Button onClick={add} disabled={!more.trim()}>
            {t('add')}
          </Button>
        </div>
      )}
    </>
  );
}
