import { Button, Dialog, FormError, tell } from '@kete/ui';
import { type ReactNode, useState } from 'react';
import { t } from '../i18n/index.ts';
import { useCompany } from './api.ts';

/** Something one changes in a window, then keeps. Who may not change it reads it. */
export function Editing({
  title,
  onClose,
  onSave,
  onRemove,
  idle,
  end,
  after,
  wide,
  may,
  ready = true,
  action = t('save'),
  children,
}: {
  title: string;
  onClose(): void;
  onSave(): Promise<unknown>;
  onRemove?: (() => Promise<unknown>) | undefined;
  /** Nothing to keep yet: one is still choosing. */
  idle?: boolean;
  /** Shown to all below what is filled: open even to who only reads. */
  after?: ReactNode;
  /** At the other end of its buttons. */
  end?: ReactNode;
  /** Who manages may, when nothing is said. */
  may?: boolean;
  /** Whether it can be kept as it is. */
  ready?: boolean;
  /** What its button says. */
  action?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const { mayManage } = useCompany();
  const allowed = may ?? mayManage;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = (job: () => Promise<unknown>, said: string) => {
    setBusy(true);
    setError(null);
    job().then(
      () => {
        tell(said);
        onClose();
      },
      (e: unknown) => {
        setError(e);
        setBusy(false);
      },
    );
  };
  return (
    <Dialog title={title} onClose={onClose} wide={!!wide}>
      <form
        className="edit"
        onSubmit={(e) => {
          e.preventDefault();
          run(onSave, t('saved'));
        }}
      >
        <fieldset className="plain" disabled={!allowed}>
          {children}
        </fieldset>
        {after}
        <FormError error={error} />
        {allowed && !idle && (
          <div className="row">
            <Button type="submit" kind="pri" busy={busy} disabled={!ready}>
              {action}
            </Button>
            <Button onClick={onClose}>{t('cancel')}</Button>
            {end}
            {onRemove && (
              <Button
                kind="gh"
                className="end"
                disabled={busy}
                onClick={() => run(onRemove, t('removed'))}
              >
                {t('remove')}
              </Button>
            )}
          </div>
        )}
      </form>
    </Dialog>
  );
}
