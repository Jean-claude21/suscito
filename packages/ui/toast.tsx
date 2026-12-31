import { useSyncExternalStore } from 'react';
import { t } from './texts.ts';

interface Toast {
  text: string;
  undo?: (() => void) | undefined;
}
let shown: Toast | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const heard = new Set<() => void>();
const set = (toast: Toast | null) => {
  shown = toast;
  heard.forEach((f) => f());
};

let describe = (_: unknown): string => t('went_wrong');
/** The application knows its errors: it says them here, once. */
export const describeErrors = (say: (error: unknown) => string) => void (describe = say);
/** What went wrong and what to do about it, in words. */
export const errorText = (error: unknown) => describe(error);

/** Says something for a few seconds: a text, or an error. */
export function tell(what: string | Error, undo?: () => void) {
  clearTimeout(timer);
  set({ text: typeof what === 'string' ? what : errorText(what), undo });
  timer = setTimeout(() => set(null), 7000);
}

export function Toaster() {
  const toast = useSyncExternalStore(
    (f) => {
      heard.add(f);
      return () => heard.delete(f);
    },
    () => shown,
  );
  return (
    <div id="toast" role="status" className={toast ? 'on' : ''}>
      {toast && <span>{toast.text}</span>}
      {toast?.undo && (
        <button
          onClick={() => {
            toast.undo!();
            set(null);
          }}
        >
          {t('undo')}
        </button>
      )}
    </div>
  );
}
