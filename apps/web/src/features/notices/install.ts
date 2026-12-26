import { useSyncExternalStore } from 'react';

interface Offer extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
let offer: Offer | null = null;
const heard = new Set<() => void>();
const set = (next: Offer | null) => {
  offer = next;
  for (const tell of heard) tell();
};
// Said once by the browser, early: kept until someone wants it, in place of its own banner.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    set(e as Offer);
  });
  window.addEventListener('appinstalled', () => set(null));
}

/** Puts Suscito among the applications; null when the browser does not offer it, or it is done. */
export function useInstall(): (() => Promise<void>) | null {
  const now = useSyncExternalStore(
    (tell) => {
      heard.add(tell);
      return () => heard.delete(tell);
    },
    () => offer,
  );
  return (
    now &&
    (async () => {
      await now.prompt();
      set(null);
    })
  );
}
