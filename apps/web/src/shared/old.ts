import type { QueryClient, QueryFilters } from '@tanstack/react-query';

/**
 * What was read is old: read again. One being read for the first time is read once more when it is over:
 * its answer may have left just before the change, and nothing would say so again.
 */
export function makeOld(client: QueryClient, which: QueryFilters = {}): void {
  const first = client
    .getQueryCache()
    .findAll({ ...which, fetchStatus: 'fetching' })
    .filter((q) => q.state.data === undefined);
  void client.invalidateQueries(which);
  for (const q of first)
    void q
      // Already on its way: this waits for it, and asks nothing more.
      .fetch()
      .catch(() => {})
      .then(() => client.invalidateQueries({ queryKey: q.queryKey, exact: true }));
}
