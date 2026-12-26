import { useSyncExternalStore } from 'react';

/** What the agents do right now, by case: heard on the live line, kept by this page alone. */
const doing = new Map<string, string[]>();
const NONE: string[] = [];
const heard = new Set<() => void>();
const tell = () => heard.forEach((f) => f());

export function stepped(id: string, tool: string) {
  const before = doing.get(id) ?? NONE;
  // The same gesture several times in a row is one.
  if (before.at(-1) === tool) return;
  doing.set(id, [...before, tool].slice(-40));
  tell();
}
export function forget(id: string) {
  if (doing.delete(id)) tell();
}
export const useSteps = (id: string) =>
  useSyncExternalStore(
    (f) => {
      heard.add(f);
      return () => heard.delete(f);
    },
    () => doing.get(id) ?? NONE,
  );
