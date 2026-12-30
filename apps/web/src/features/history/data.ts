import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { GoneBack, Mark, Past } from '../../../../server/src/features/history/index.ts';
import { call, type Json, useCompany } from '../../shared/api.ts';

export type PastJ = Json<Past>;
export const KINDS = ['all', 'people', 'agents', 'records', 'sent', 'settings'] as const;
export type Kind = (typeof KINDS)[number];

export function usePast(kind: Kind) {
  const { id, path } = useCompany();
  return useInfiniteQuery({
    queryKey: [id, 'history', kind],
    queryFn: ({ pageParam }) =>
      call<{ lines: PastJ[]; next: Mark | null }>(
        'GET',
        `${path}/history?${new URLSearchParams({ kind, ...(pageParam && { ...pageParam }) })}`,
      ),
    initialPageParam: null as Mark | null,
    getNextPageParam: (last) => last.next ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export const PERIODS = ['morning', 'today', 'yesterday', 'week'] as const;
export type Period = (typeof PERIODS)[number];
/** The two ends of a period, by the clock of whoever reads. */
export function endsOf(period: Period): { since: string; until?: string } {
  const now = new Date();
  const midnight = (back = 0) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).toISOString();
  if (period === 'morning')
    return {
      since: midnight(),
      until: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).toISOString(),
    };
  return { since: midnight(period === 'today' ? 0 : period === 'yesterday' ? 1 : 6) };
}
export type GoneBackJ = Json<GoneBack>;
export interface BackAsked {
  agent: string;
  since: string;
  until?: string;
  off: string[];
}
/** What going back would do. Nothing is written: it is asked again as soon as something moves. */
export function useBackShown(asked: BackAsked) {
  const { id, path } = useCompany();
  return useQuery({
    queryKey: [id, 'history', 'back', asked],
    queryFn: () => call<GoneBackJ>('POST', `${path}/history/back`, asked),
    enabled: !!asked.agent,
    placeholderData: keepPreviousData,
  });
}
