// « What should change? »: a few words for the agent, or a wish ready to be asked.
import { Button } from '@kete/ui';
import { type KeyboardEvent, useState } from 'react';
import { t } from '../../i18n/index.ts';

/** What one asks of any text. */
const READY = ['wish_shorter', 'wish_kinder', 'wish_firmer'] as const;

export function Wish({
  label,
  button,
  ready,
  busy,
  onAsk,
  onCancel,
  onMyself,
}: {
  label: string;
  button: string;
  ready: boolean;
  busy: boolean;
  onAsk(words: string): void;
  onCancel(): void;
  onMyself: (() => void) | undefined;
}) {
  const [text, setText] = useState('');
  const ask = () => text.trim() && !busy && onAsk(text.trim());
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      // What is around it stays open.
      e.stopPropagation();
      e.preventDefault();
      onCancel();
    } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      ask();
    }
  };
  return (
    <form
      className="ed wish"
      onSubmit={(e) => {
        e.preventDefault();
        ask();
      }}
    >
      <label className="fd">
        <span>{label}</span>
        <textarea
          className="inp"
          rows={2}
          autoFocus
          maxLength={4000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={keys}
        />
      </label>
      {ready && (
        <div className="row ready">
          {READY.map((key) => (
            <Button key={key} busy={busy} onClick={() => onAsk(t(key))}>
              {t(key)}
            </Button>
          ))}
        </div>
      )}
      <div className="row">
        <Button type="submit" kind="pri" busy={busy} disabled={!text.trim()}>
          {button}
        </Button>
        {onMyself && (
          <Button icon="pen" onClick={onMyself}>
            {t('correct_myself')}
          </Button>
        )}
        <Button kind="gh" onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
}
