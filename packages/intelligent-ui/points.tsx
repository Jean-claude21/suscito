import type { PieceOf } from '@kete/pieces';
import { Icon, type IconName } from '@kete/ui';
import { useState } from 'react';
import type { Lend } from './piece.tsx';
import { t } from './texts.ts';

type Point = PieceOf<'points'>['points'][number];
const TONE: Record<Point['tone'], [IconName, Parameters<typeof t>[0]] | null> = {
  plain: null,
  waits: ['clock', 'tone_waits'],
  wrong: ['alert', 'tone_wrong'],
  good: ['check', 'tone_good'],
};
/** What the person asks when they press: it says what it is about, for it is read on its own. */
const said = (point: Point, offer: string) => `${offer} (${point.label})`;

/** What deserves attention: each leads to where it is, and may be acted on in one press. */
export function Points({ piece, lend }: { piece: PieceOf<'points'>; lend: Lend }) {
  const [sending, send] = useState<string>();
  const { ask } = lend;
  return (
    <ul className="pi-q">
      {piece.points.map((p) => {
        const tone = TONE[p.tone];
        return (
          <li key={p.label} className={p.tone}>
            <span className="pi-qi">{tone && <Icon name={tone[0]} size={15} />}</span>
            <div>
              <p className="pi-ql">
                {tone && <span className="sr">{t(tone[1])} : </span>}
                {(p.about && lend.open?.(p.about, p.label)) ?? <b>{p.label}</b>}
              </p>
              {p.detail && <p>{p.detail}</p>}
              {ask && p.offers.length > 0 && (
                <div className="row">
                  {p.offers.map((offer) => {
                    const text = said(p, offer);
                    return ask.done(text) ? (
                      <span key={offer} className="pi-qd">
                        <Icon name="check" size={13} />
                        {offer}
                        <span className="sr"> ({t('asked')})</span>
                      </span>
                    ) : (
                      <button
                        key={offer}
                        type="button"
                        className="btn"
                        disabled={!!sending}
                        onClick={() => {
                          send(text);
                          void ask.send(text).finally(() => send(undefined));
                        }}
                      >
                        {offer}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
