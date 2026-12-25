import { useSyncExternalStore } from 'react';
import { ApiError } from '../api.ts';
import { has, t } from '../i18n/index.ts';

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

/** What went wrong and what to do about it, in words. */
export function errorText(error: unknown): string {
  const code = error instanceof ApiError ? error.code : 'internal';
  const key = `error_${code}`;
  return t(has(key) ? key : 'error_internal');
}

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
