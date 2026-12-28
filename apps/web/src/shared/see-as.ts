import { useSyncExternalStore } from 'react';
import type { Role } from './api.ts';

/** Someone whose screens are looked at by who manages: everything is read as they would read it. */
export interface SeenAs {
  company: string;
  id: string;
  name: string;
  role: Role;
}
const KEY = 'see-as';
const heard = new Set<() => void>();
let now: SeenAs | null = JSON.parse(globalThis.sessionStorage?.getItem(KEY) ?? 'null') as null;

export const seenAs = () => now;
export function seeAs(next: SeenAs | null) {
  now = next;
  if (next) sessionStorage.setItem(KEY, JSON.stringify(next));
  else sessionStorage.removeItem(KEY);
  heard.forEach((tell) => tell());
}
export const useSeenAs = () =>
  useSyncExternalStore((tell) => {
    heard.add(tell);
    return () => heard.delete(tell);
  }, seenAs);
