// The addresses of the company, and the letters that came by them, as the screens read them.
import { useInfiniteQuery } from '@tanstack/react-query';
import type { Aside } from '@kete/work';
import { call, type Json, useCompany, useRead } from '../../shared/api.ts';
import { useMay } from '../../shared/rights.ts';

export type Via = 'gmail' | 'outlook' | 'other';
export interface Settings {
  rules: {
    sort: 'alone' | 'ask';
    draft: 'alone' | 'never';
    known: 'ask' | 'alone' | 'never';
    fresh: 'ask' | 'never';
  };
  aside: { ad: boolean; automatic: boolean };
  never: string[];
}
export interface Box {
  id: string;
  address: string;
  state: 'waiting' | 'tried' | 'on';
  reader: string | null;
  /** The rest is told to who manages. */
  via: Via;
  to: string;
  tried: string | null;
  confirm: { code: string; link: string | null } | null;
  settings: Settings;
}
export const useBoxes = () => useRead<{ offered: boolean; boxes: Box[] }>(['mail'], '/mail');

export type Group = 'read' | 'busy' | 'done' | 'aside';
export interface Letter {
  id: string;
  title: string;
  group: Group;
  at: string;
  with: string;
  aside: Json<Aside> | null;
}
export type WholeLetter = Letter & {
  address: string;
  records: { model: string; id: string; title: string }[];
};
const PAGE = 40;
export function useLetters(group: Group, enabled = true) {
  const { id, path } = useCompany();
  return useInfiniteQuery({
    queryKey: [id, 'letters', group],
    queryFn: ({ pageParam }) =>
      call<Letter[]>(
        'GET',
        `${path}/letters?${new URLSearchParams({ group, ...(pageParam && { before: pageParam }) })}`,
      ),
    initialPageParam: '',
    getNextPageParam: (last) => (last.length === PAGE ? last.at(-1)!.at : undefined),
    enabled,
  });
}
export function useLettersToRead(): number {
  const { seesCases } = useMay();
  return useRead<{ n: number }>(['letters', 'count'], '/letters/count', seesCases).data?.n ?? 0;
}
export const useLetter = (id: string) =>
  useRead<WholeLetter>(['letters', 'one', id], `/letters/${id}`);

/** The name someone gives, or their address. */
export const nameIn = (from: string) =>
  /^\s*"?([^"<]*[^"<\s])"?\s*</.exec(from)?.[1] ?? from.replace(/^<|>$/g, '');
/** When none is said, the address says it already. */
export const addressIn = (from: string) => /<([^<>]+)>\s*$/.exec(from)?.[1] ?? '';
