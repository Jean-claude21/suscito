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
  atPen.delete(id);
  tell();
}
/** What an agent is writing, by run: seen while it comes, then replaced by what it said. */
const writing = new Map<string, string>();
/** The talks where the last thing seen is writing, not a tool. */
const atPen = new Set<string>();
export function wrote(id: string, run: string, text: string) {
  writing.set(run, text);
  atPen.add(id);
  tell();
}
export const useWriting = (run: string | undefined) => useHeard(() => writing.get(run ?? ''));

export const useAtPen = (id: string) => useHeard(() => atPen.has(id));

export function forget(id: string, run: string) {
  atPen.delete(id);
  if ([doing.delete(id), writing.delete(run)].some(Boolean)) tell();
}
const useHeard = <T>(read: () => T) =>
  useSyncExternalStore((f) => {
    heard.add(f);
    return () => heard.delete(f);
  }, read);
export const useSteps = (id: string) => useHeard(() => doing.get(id) ?? NONE);
