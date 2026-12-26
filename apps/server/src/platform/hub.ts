/** Who listens right now: open pages by company, machines by person. In memory, never the database. */
export function createHub() {
  const listeners = new Map<string, Set<(event: string) => void>>();
  return {
    listen(key: string, heard: (event: string) => void): () => void {
      const set = listeners.get(key) ?? new Set();
      listeners.set(key, set.add(heard));
      return () => {
        set.delete(heard);
        if (!set.size && listeners.get(key) === set) listeners.delete(key);
      };
    },
    tell(key: string, event: string): void {
      for (const heard of listeners.get(key) ?? []) heard(event);
    },
    present: (key: string) => listeners.has(key),
  };
}
export type Hub = ReturnType<typeof createHub>;
