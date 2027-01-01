import type { Page } from '@kete/paper';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { call, useCompany, useDo, useRead } from '../../shared/api.ts';

/** The same on every document of the company. */
export interface HeadJ {
  name: string;
  color: string;
  foot: string;
  lang: 'fr' | 'en';
  logo: string | null;
}
/** What the documents of a table hold, in this order. */
export interface PaperJ {
  title: string;
  to: string | null;
  earlier?: { label: string; by: string; fields: string[] } | null;
  fields: string[];
  end: string;
  sign: string;
}
export interface SentJ {
  id: string;
  name: string;
  /** Empty for who may not know it. */
  to: string;
  by: string | null;
  at: string;
  state: 'doing' | 'done' | 'failed' | 'unsure';
  open: boolean;
}
export interface MadeJ {
  name: string;
  sheet: { width: number; height: number };
  pages: Page[];
  logo: string | null;
  /** The letters no document can hold. */
  unwritten: string[];
  /** Proposed to whoever sends it. */
  email: string | null;
  subject: string;
  text: string;
  /** Where the answer goes. */
  answers: string;
  sends: boolean;
  sent: SentJ[];
}

export const usePapers = () =>
  useRead<{ head: HeadJ; company: string; papers: Record<string, PaperJ> }>(['papers'], '/papers');

/** The document of a record as it would leave now; `drafts`, as it would with these settings. */
export function useMade(record: string | undefined, drafts?: { head: HeadJ; paper: PaperJ }) {
  const { id, path } = useCompany();
  return useQuery({
    queryKey: [id, 'paper', record, drafts ?? null],
    queryFn: () => call<MadeJ>('POST', `${path}/records/${record}/paper`, drafts),
    enabled: !!record,
    // While one writes, the page stays until the next is there.
    placeholderData: (before, query) => (query?.queryKey[2] === record ? before : undefined),
    ...(drafts && { gcTime: 10_000 }),
  });
}

const SETTLES = { then: ['papers', 'paper'], line: 'papers' };
export const useKeepHead = () =>
  useDo<HeadJ>((path, head) => call('PUT', `${path}/papers/head`, head), SETTLES);
export const useKeepPaper = () =>
  useDo<{ model: string; paper: PaperJ | null }>(
    (path, { model, paper }) => call('PUT', `${path}/papers/${model}`, { paper }),
    SETTLES,
  );
/** What a table would show, before anyone chose. */
export const useFirst = () =>
  useDo<string, PaperJ>((path, model) => call('GET', `${path}/papers/${model}/first`));

/** What one writes, once they stop for an instant. */
export function useCalm<T>(value: T, ms = 250): T {
  const [calm, set] = useState(value);
  useEffect(() => {
    const later = setTimeout(() => set(value), ms);
    return () => clearTimeout(later);
  }, [value, ms]);
  return calm;
}
