import { Button, Icon } from '@kete/ui';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { AgentFace } from '../../shared/face.tsx';
import { said, words } from './words.ts';

const FIRST = 30;
type Step = 'write' | 'ask' | 'right' | 'left';

/** The loop, played by who visits: they correct, the rule is offered, the next one follows it. */
export function TryIt() {
  const w = words();
  const [step, setStep] = useState<Step>('write');
  const [n, setN] = useState('30');
  const box = useRef<HTMLDivElement>(null);
  const share = Number(n);
  const changed = share !== FIRST && share > 0 && share <= 100;
  const at = useRef<Step>(step);
  useEffect(() => {
    if (at.current === step) return;
    at.current = step;
    // Whoever plays with the keyboard goes on from what has just come.
    box.current?.querySelector<HTMLElement>('[data-next]')?.focus({ preventScroll: true });
  }, [step]);
  const keep = (e: FormEvent) => {
    e.preventDefault();
    if (changed) setStep('ask');
  };
  const over = step === 'right' || step === 'left';
  return (
    <div className="ld-try" ref={box} aria-live="polite">
      {over ? (
        <Paper key="next" name={w.try_next} to={w.try_next_for} lines={w.try_next_lines}>
          <p className="ld-field">
            {w.before} <b>{step === 'right' ? share : FIRST}</b> {w.after}
            {step === 'right' && <Icon name="check" size={20} />}
          </p>
        </Paper>
      ) : (
        <Paper key="first" name={w.try_name} to={w.try_for} lines={w.try_lines}>
          <form className="ld-fix" onSubmit={keep}>
            <label className="ld-field on">
              {w.before}{' '}
              <input
                aria-label={w.share}
                inputMode="numeric"
                maxLength={3}
                value={n}
                readOnly={step !== 'write'}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setN(e.target.value.replace(/\D/g, ''))}
              />{' '}
              {w.after}
            </label>
            {step === 'write' && (
              <Button type="submit" kind="pri" disabled={!changed}>
                {w.keep}
              </Button>
            )}
          </form>
        </Paper>
      )}
      {step === 'ask' && (
        <div className="ld-rule">
          <AgentFace look={0} size={52} mood="wait" />
          <div>
            <h3>{t('ask_skill', { name: w.skill })}</h3>
            <p>{said(w.rule, 'n', share)}</p>
            <div className="ld-row">
              <button type="button" className="btn pri" data-next onClick={() => setStep('right')}>
                {w.accept}
              </button>
              <button type="button" className="btn" onClick={() => setStep('left')}>
                {w.refuse}
              </button>
            </div>
          </div>
        </div>
      )}
      {over && (
        <div className="ld-rule">
          <AgentFace look={0} size={52} mood="work" />
          <div>
            <h3>{step === 'right' ? w.right : w.left}</h3>
            <button
              type="button"
              className="btn"
              data-next
              onClick={() => {
                setN(String(FIRST));
                setStep('write');
              }}
            >
              {w.restart}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const Paper = ({
  name,
  to,
  lines,
  children,
}: {
  name: string;
  to: string;
  lines: string[][];
  children: ReactNode;
}) => (
  <div className="ld-paper">
    <h3>{name}</h3>
    <span>{to}</span>
    <dl>
      {lines.map(([what, price]) => (
        <div key={what}>
          <dt>{what}</dt>
          <dd>{price}</dd>
        </div>
      ))}
    </dl>
    <span>{words().terms}</span>
    {children}
  </div>
);
