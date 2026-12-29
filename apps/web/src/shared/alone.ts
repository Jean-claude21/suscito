// One application by itself in this tab: its name, its pages, nothing around.
import { useSyncExternalStore } from 'react';

const KEY = 'alone';
const heard = new Set<() => void>();
interface Alone {
  company: string;
  app: string;
}
let now: Alone | null = JSON.parse(globalThis.sessionStorage?.getItem(KEY) ?? 'null') as null;

/** Kept by the tab, so that every link of the application goes on working. */
export function setAlone(next: Alone | null) {
  now = next;
  if (next) sessionStorage.setItem(KEY, JSON.stringify(next));
  else sessionStorage.removeItem(KEY);
  heard.forEach((tell) => tell());
}
/** The address of an application by itself: what one gives to whoever only works there. */
export const aloneAt = (company: string, app: string) => `/c/${company}/alone/${app}`;
/** Which application this tab shows alone, if it does. */
export const useAlone = (company: string) =>
  useSyncExternalStore(
    (tell) => {
      heard.add(tell);
      return () => heard.delete(tell);
    },
    () => (now?.company === company ? now.app : undefined),
  );
