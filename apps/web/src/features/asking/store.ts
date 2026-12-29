// The agent beside the page, one for each application, as long as this tab is open.
import { useSyncExternalStore } from 'react';
import type { Shown } from '../../shared/pointing.ts';

export interface Asking {
  agent: string;
  /** The conversation that began here. */
  talk?: string | undefined;
  /** What one shows with the next message. */
  at?: Shown | undefined;
  /** The page it was last told of: said again only when it changes. */
  told?: string | undefined;
  /** Another conversation begins: it is written in afresh. */
  turn: number;
  /** A ready task is leaving. */
  leaving?: boolean;
}

let now: { open: Record<string, Asking>; pointing: string | null } = { open: {}, pointing: null };
const heard = new Set<() => void>();
const set = (next: Partial<typeof now>) => {
  now = { ...now, ...next };
  heard.forEach((tell) => tell());
};
const use = <T>(read: () => T) =>
  useSyncExternalStore((tell) => {
    heard.add(tell);
    return () => heard.delete(tell);
  }, read);

export const useAsking = (app: string | undefined) => use(() => (app ? now.open[app] : undefined));
/** Whether one is choosing what to show. */
export const usePointing = (app: string | undefined) => use(() => !!app && now.pointing === app);

export const asking = {
  open: (app: string, agent: string, more: Partial<Asking> = {}) =>
    set({
      open: { ...now.open, [app]: { turn: (now.open[app]?.turn ?? 0) + 1, ...more, agent } },
    }),
  /** Changes it, if it is still open. */
  change: (app: string, more: Partial<Asking>) => {
    const was = now.open[app];
    if (was) set({ open: { ...now.open, [app]: { ...was, ...more } } });
  },
  close: (app: string) => {
    const open = { ...now.open };
    delete open[app];
    set({ open, pointing: null });
  },
  point: (app: string | null) => set({ pointing: app }),
};
