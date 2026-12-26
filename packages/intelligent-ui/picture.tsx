import type { Given, PieceOf } from '@kete/pieces';
import { Button, IconButton } from '@kete/ui';
import type { KeyboardEvent, MouseEvent } from 'react';
import { t } from './texts.ts';

const WAY: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const within = (n: number) => Math.round(Math.min(100, Math.max(0, n)) * 10) / 10;

/** An image, and what is to be seen on it. */
export function Picture({
  piece,
  version,
  onChange,
  source,
}: {
  piece: PieceOf<'picture'>;
  version: Given['picture'];
  onChange?: ((next: Given['picture']) => void) | undefined;
  source: string;
}) {
  const add = (x: number, y: number) =>
    onChange!([...version, { x: within(x), y: within(y), text: '' }]);
  const place = (e: MouseEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    add(((e.clientX - box.left) / box.width) * 100, ((e.clientY - box.top) / box.height) * 100);
  };
  const change = (i: number, what: Partial<Given['picture'][number]>) =>
    onChange!(version.map((m, n) => (n === i ? { ...m, ...what } : m)));
  const step = (e: KeyboardEvent, i: number) => {
    const way = WAY[e.key];
    if (!way) return;
    e.preventDefault();
    const { x, y } = version[i]!;
    change(i, { x: within(x + way[0]), y: within(y + way[1]) });
  };
  return (
    <>
      <div className="pi-m">
        {/* The picture takes the pointer; the keyboard has the button below. */}
        <img
          src={source}
          alt={piece.title ?? ''}
          className={onChange ? 'may' : ''}
          onClick={onChange ? place : undefined}
        />
        {version.map((m, i) => {
          const at = { left: `${m.x}%`, top: `${m.y}%` };
          return onChange ? (
            <button
              key={i}
              type="button"
              style={at}
              aria-label={`${t('mark', { n: i + 1 })} : ${m.text}`}
              onKeyDown={(e) => step(e, i)}
            >
              {i + 1}
            </button>
          ) : (
            <span key={i} style={at} aria-hidden="true">
              {i + 1}
            </span>
          );
        })}
      </div>
      {onChange && <p className="tx">{t('mark_how')}</p>}
      {version.length > 0 ? (
        <ol className="pi-p">
          {version.map((m, i) => (
            <li key={i}>
              <span className="pi-i">{i + 1}</span>
              {onChange ? (
                <>
                  <input
                    className="inp"
                    required
                    maxLength={300}
                    // The one just put there is the one to say.
                    autoFocus={m.text === ''}
                    aria-label={t('mark_text', { n: i + 1 })}
                    placeholder={t('mark_what')}
                    value={m.text}
                    onChange={(e) => change(i, { text: e.target.value })}
                  />
                  <span className="pi-b">
                    <IconButton
                      small
                      icon="x"
                      name={t('mark_out', { n: i + 1 })}
                      onClick={() => onChange(version.filter((_, n) => n !== i))}
                    />
                  </span>
                </>
              ) : (
                <span>{m.text}</span>
              )}
            </li>
          ))}
        </ol>
      ) : (
        !onChange && <p className="tx">{t('marks_none')}</p>
      )}
      {onChange && (
        <Button kind="gh" icon="plus" onClick={() => add(50, 50)}>
          {t('mark_add')}
        </Button>
      )}
    </>
  );
}
