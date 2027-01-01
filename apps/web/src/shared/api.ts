import { type FileCard, tell } from '@kete/ui';
import type {
  Block,
  Change,
  Counts,
  Entry,
  Linked,
  Model,
  OpInput,
  Query,
  Summary,
  SummaryResult,
} from '@kete/base';
import type { FileGroup, StoredFile } from '@kete/files';
import type { KeptBoard, KeptView } from '@kete/views';
import type {
  ActionKind,
  Ask,
  Briefing,
  Brought,
  Case,
  Fact,
  Found,
  HeldAttribution,
  Lesson,
  Listed,
  Next,
  RankedAgent,
  Review,
  Project,
  Team,
  Work,
} from '@kete/work';
import {
  keepPreviousData,
  QueryClient,
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
} from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { seenAs, useSeenAs } from './see-as.ts';

/** What a type becomes once it has crossed the network. */
export type Json<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Json<U>[]
    : T extends object
      ? { [K in keyof T]: Json<T[K]> }
      : T;

export type Role = 'admin' | 'member' | 'reader';
export interface Machine {
  id: string;
  name: string;
  kind: 'own' | 'sandbox';
  agents: string[];
  state: 'on' | 'asleep' | 'away' | 'preparing' | 'signed_out' | 'failed';
}
/** Agents can think there, now or as soon as work comes. */
export const ready = (m: Machine) => m.state === 'on' || m.state === 'asleep';
export interface Me {
  id: string;
  email: string;
  name: string;
  locale: 'fr' | 'en';
  zone: string;
  terms: boolean;
  companies: { id: string; name: string; role: Role }[];
  machines: Machine[];
  /** Whether a sandbox can be asked for. */
  sandbox: boolean;
  /** Whether one can speak instead of writing. */
  voice: boolean;
  /** Whether a message that names no one finds its agent by itself. */
  sorts: boolean;
}
export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
}
export type AgentJ = Json<RankedAgent>;
export type TeamJ = Json<Team>;
export type ProjectJ = Json<Project>;
export type AttributionJ = Json<HeldAttribution>;
export type AskJ = Json<Ask>;
/** What one asked an agent to bring, and what it brought last. */
export type BriefingJ = Json<Briefing> & { last: Json<Brought>[] };
export type CaseJ = Json<Listed>;
/** A talk, wherever it comes from. */
export type TalkJ = Json<Case>;
export type FactJ = Json<Fact> & { caseTitle: string };
/** With the places it is attached to. */
export type FileJ = Json<StoredFile> & { on: { kind: string; id: string }[] };
export type Story = Json<Awaited<ReturnType<Work['story']>>> & { files: FileJ[] };
export type RunJ = Story['runs'][number];
export type ModelJ = Json<Model>;
export type EntryJ = Json<Entry>;
export type ChangeJ = Json<Change>;
export interface WorkNow {
  agents: AgentJ[];
  teams: TeamJ[];
  projects: ProjectJ[];
  attributions: AttributionJ[];
  actions: Json<ActionKind>[];
  busy: { agent: string; running: number; ready: number }[];
  /** Agents called as often as was allowed this month. */
  capped: string[];
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: Record<string, unknown>;
  constructor(code: string, status: number, details: Record<string, unknown> = {}) {
    super(code);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let answer: Response;
  const as = seenAs();
  const seeing = as && path.startsWith(`/v1/c/${as.company}/`) ? { 'x-see-as': as.id } : {};
  try {
    answer = await fetch(path, {
      method,
      ...(method === 'GET'
        ? { headers: seeing }
        : {
            headers: { 'content-type': 'application/json', ...seeing },
            body: JSON.stringify(body ?? {}),
          }),
    });
  } catch {
    throw new ApiError('offline', 0);
  }
  const text = await answer.text();
  let read: unknown = null;
  try {
    read = text ? JSON.parse(text) : null;
  } catch {
    // Not from our server: a proxy, a page in between.
    throw new ApiError('internal', answer.status || 500);
  }
  if (answer.ok) return read as T;
  // The session ended while the page was open: the way in is shown, and leads back here.
  if (answer.status === 401 && path.startsWith('/v1/')) client.setQueryData(['me'], null);
  const { error } = (read ?? {}) as {
    error?: { code: string; details?: Record<string, unknown> };
  };
  throw new ApiError(error?.code ?? 'internal', answer.status, error?.details);
}

export const cardOf = (path: string, f: Pick<FileJ, 'id' | 'name' | 'type' | 'size'>): FileCard => {
  const url = `${path}/files/${f.id}`;
  return { id: f.id, name: f.name, type: f.type, size: f.size, url, download: `${url}?download` };
};
/** Sends one file. It is attached where `on` says, or by the message it goes with. */
export function useSend(on?: string) {
  const { path } = useCompany();
  return async (file: File): Promise<FileCard> => {
    const query = new URLSearchParams({ name: file.name, ...(on ? { on } : {}) });
    const answer = await fetch(`${path}/files?${query}`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: file,
    }).catch(() => {
      throw new ApiError('offline', 0);
    });
    const read = await answer.json().catch(() => null);
    if (!answer.ok) throw new ApiError(read?.error?.code ?? 'internal', answer.status);
    return cardOf(path, read as FileJ);
  };
}
export const client = new QueryClient({
  defaultOptions: {
    queries: {
      // The server says when something moved: nothing is asked again without a reason.
      staleTime: Infinity,
      refetchOnWindowFocus: false,
      retry: (n, error) => n < 2 && !(error instanceof ApiError && error.status in KNOWN),
    },
    // Without a network, what is written fails at once and says so, rather than wait in silence.
    mutations: { networkMode: 'always' },
  },
});
/** Asking again would answer the same. */
const KNOWN = { 400: 1, 401: 1, 403: 1, 404: 1, 409: 1 };

export const useMe = () =>
  useQuery({ queryKey: ['me'], queryFn: () => call<Me | null>('GET', '/auth/me'), retry: false });

/** The company of the address, and what one may do in it. */
export function useCompany() {
  const { company } = useParams({ strict: false }) as { company: string };
  const { data: me } = useMe();
  const as = useSeenAs();
  /** Looked at as someone else sees it: nothing can be changed. */
  const seeing = as?.company === company ? as : undefined;
  const mine = me?.companies.find((c) => c.id === company);
  const role = seeing?.role ?? mine?.role ?? 'reader';
  return {
    id: company,
    path: `/v1/c/${company}`,
    name: mine?.name ?? '',
    role,
    seeing,
    mayWork: !seeing && role !== 'reader',
    mayManage: !seeing && role === 'admin',
    me: seeing ? { ...me!, id: seeing.id, name: seeing.name } : me!,
  };
}

export function useRead<T>(key: unknown[], path: string, enabled = true) {
  const { id, path: base } = useCompany();
  return useQuery({
    queryKey: [id, ...key],
    queryFn: () => call<T>('GET', base + path),
    enabled,
  });
}
export const useWork = () => useRead<WorkNow>(['work'], '/work');
export const useRequests = () => useRead<AskJ[]>(['requests'], '/requests');
export const useRequest = (id: string) => useRead<AskJ>(['request', id], `/requests/${id}`);
/** Nobody else's: they are not there when one looks as someone. */
export const useBriefings = () =>
  useRead<BriefingJ[]>(['briefings'], '/briefings', !useCompany().seeing);
export const useMembers = () => useRead<Member[]>(['members'], '/members');
export const useRecent = () => useRead<FactJ[]>(['recent'], '/recent');
export type LessonJ = Json<Lesson>;
export const useLessons = () => useRead<LessonJ[]>(['lessons'], '/lessons');
export type ReviewJ = Json<Review>;
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
/** How agents did over the last days, those of the reader. One agent, or all of them. */
export const useReview = (days: number, agent?: string) =>
  useRead<ReviewJ[]>(
    ['review', agent ?? 'all', days],
    `/review?${new URLSearchParams({ days: `${days}`, zone, ...(agent && { agent }) })}`,
  );
/** What an attribution can be tried with, and what was tried before. */
export const useTrials = (attribution: string) =>
  useRead<{ examples: { id: string; title: string; at: string }[]; trials: CaseJ[] }>(
    ['trials', attribution],
    `/attributions/${attribution}/trials`,
  );
export type SaidJ = Story['messages'][number];
/** `from`: with all that was said since a little before this message. */
export function useStory(id: string | null, from?: string) {
  const { id: company, path } = useCompany();
  return useQuery({
    queryKey: [company, 'case', id, ...(from ? [from] : [])],
    queryFn: () => call<Story>('GET', `${path}/cases/${id}${from ? `?from=${from}` : ''}`),
    enabled: !!id,
    // More of the same conversation: what is on the screen stays until it is there.
    placeholderData: (before) => (from && before?.case.id === id ? before : undefined),
  });
}
/** One message of a talk, and what answers it. */
export const useThread = (talk: string, message: string) =>
  useRead<Pick<Story, 'messages' | 'files'>>(
    ['case', talk, 'thread', message],
    `/cases/${talk}/messages/${message}/thread`,
  );
/** What was said that holds these words, in one talk or in all those one reads. */
export function useSaid(text: string, talk?: string) {
  const asked = text.trim();
  return useQuery({
    queryKey: [useCompany().id, 'cases', 'said', talk ?? '', asked],
    queryFn: useSaidIn(asked, talk),
    enabled: asked.length > 1,
    placeholderData: keepPreviousData,
  });
}
function useSaidIn(text: string, talk?: string) {
  const { path } = useCompany();
  return () =>
    call<{ found: Json<Found>[]; talks: TalkJ[] }>(
      'GET',
      `${path}/said?${new URLSearchParams({ text, ...(talk ? { talk } : {}) })}`,
    );
}
export const useModels = () => useRead<ModelJ[]>(['models'], '/models');
export const useRecord = (id: string | undefined) =>
  useRead<EntryJ>(['record', id], `/records/${id}`, !!id);

/** Several records at once, those gone aside. */
export function useRecordsOf(ids: string[]): Map<string, EntryJ> {
  const { id, path } = useCompany();
  return useQueries({
    queries: ids.map((one) => ({
      queryKey: [id, 'record', one],
      queryFn: () => call<EntryJ>('GET', `${path}/records/${one}`),
    })),
    combine: (all) => new Map(all.flatMap(({ data }) => (data ? [[data.id, data]] : []))),
  });
}
/** Their names. */
export const useTitles = (ids: string[]): Map<string, string> =>
  new Map([...useRecordsOf(ids)].map(([id, r]) => [id, r.title]));
/** The records that lead to this one, by model and field. */
/** What is asked about a record, and what is to come of it. */
export const useNext = (id: string) =>
  useRead<Json<Next>[]>(['record', id, 'next'], `/records/${id}/next`);
export const useLinked = (id: string) =>
  useRead<Linked[]>(['record', id, 'linked'], `/records/${id}/linked`);
/** The talk held on a record, once someone began it. */
export const useRecordTalk = (id: string) =>
  useRead<{ talk: string | null }>(['record-talk', id], `/records/${id}/talk`);
/** The sections a company keeps ready. */
export const useBlocks = () => useRead<Block[]>(['blocks'], '/blocks');
/** What a file is, without its bytes. */
export const useFile = (id: string) => useRead<FileJ>(['file', id], `/files/${id}/about`);
/** The files on these places. */
export const useFilesOn = (places: string[]) =>
  useRead<FileJ[]>(['files', 'on', ...places], `/files?on=${places.join(',')}`, places.length > 0);

/** What one looks for among all that went by, page after page. */
export interface Looked {
  group?: FileGroup;
  by?: string[];
  q?: string;
  limit?: number;
}
function useLibrary<T extends { at: string }>(what: 'files' | 'links', asked: Looked) {
  const { id, path } = useCompany();
  const { limit = 48, by, ...rest } = asked;
  return useInfiniteQuery({
    queryKey: [id, 'files', what, asked],
    queryFn: ({ pageParam }) =>
      call<T[]>(
        'GET',
        `${path}/${what}?${new URLSearchParams({
          ...rest,
          limit: String(limit),
          ...(by?.length ? { by: by.join(',') } : {}),
          ...(pageParam ? { before: pageParam } : {}),
        })}`,
      ),
    initialPageParam: '',
    getNextPageParam: (last) => (last.length === limit ? last.at(-1)!.at : undefined),
    placeholderData: keepPreviousData,
  });
}
export type FoundFile = FileJ & {
  case: TalkJ | null;
  record: { id: string; title: string; model: string } | null;
};
export type FoundLink = Story['messages'][number] & {
  caseTitle: string;
  caseKind: 'case' | 'talk';
};
export const useFiles = (asked: Looked) => useLibrary<FoundFile>('files', asked);
export const useLinks = (asked: Looked) => useLibrary<FoundLink>('links', asked);

const PAGE = 50;
/** Talks, cases or both, the last moved first; with `agents`, only what these took part in. */
export function useCases(
  kind?: 'case' | 'talk',
  agents: string[] = [],
  /** Those one is in, or the one with this person. */
  only: { mine?: '1'; person?: string } = {},
) {
  const { id, path } = useCompany();
  return useInfiniteQuery({
    queryKey: [id, 'cases', kind ?? '', agents, only],
    queryFn: ({ pageParam }) =>
      call<CaseJ[]>(
        'GET',
        `${path}/cases?${new URLSearchParams({
          ...(kind ? { kind } : {}),
          ...only,
          ...(agents.length ? { agents: agents.join(',') } : {}),
          ...(pageParam ? { before: pageParam } : {}),
        })}`,
      ),
    initialPageParam: '',
    getNextPageParam: (last) => (last.length === PAGE ? last.at(-1)!.moved : undefined),
  });
}
/** The conversations one is in. */
export const useMyTalks = () => useCases('talk', [], { mine: '1' });

/** Those a team, a project or the company keeps: always there, however quiet. */
export const useKeptTalks = () =>
  useRead<CaseJ[]>(['cases', 'kept'], '/cases?kind=talk&mine=1&kept=1&state=open');

/** The day it is here: what `today` means for who asks. */
const dayHere = () => new Date().toLocaleDateString('sv');
export type KeptViewJ = Json<KeptView>;
export type KeptBoardJ = Json<KeptBoard>;
export const useViews = () => useRead<KeptViewJ[]>(['views'], '/views');
export const useBoards = () => useRead<KeptBoardJ[]>(['boards'], '/boards');
export function useSummary(query: Summary, enabled = true) {
  const { id, path } = useCompany();
  const asked = { ...query, asker: { day: dayHere() } };
  return useQuery({
    queryKey: [id, 'records', 'summary', asked],
    queryFn: () => call<SummaryResult>('POST', `${path}/records/summary`, asked),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** How many each of these filters would show. */
export function useCounts(query: Counts, enabled = true) {
  const { id, path } = useCompany();
  const asked = { ...query, asker: { day: dayHere() } };
  return useQuery({
    queryKey: [id, 'records', 'counts', asked],
    queryFn: () => call<number[]>('POST', `${path}/records/counts`, asked),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useRecords(given: Query, enabled = true) {
  const query = { ...given, asker: { day: dayHere() } };
  const { id, path } = useCompany();
  return useInfiniteQuery({
    queryKey: [id, 'records', query],
    queryFn: ({ pageParam }) =>
      call<{ records: EntryJ[]; next: string | null }>('POST', `${path}/records/list`, {
        ...query,
        ...(pageParam ? { after: pageParam } : {}),
      }),
    initialPageParam: '',
    getNextPageParam: (last) => last.next ?? undefined,
    placeholderData: keepPreviousData,
    enabled,
  });
}
export function useChanges(record?: string) {
  const { id, path } = useCompany();
  return useInfiniteQuery({
    queryKey: [id, 'changes', record ?? ''],
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams({
        ...(record ? { record } : {}),
        ...(pageParam ? { before: pageParam } : {}),
      });
      return call<{ changes: ChangeJ[]; next: string | null }>('GET', `${path}/changes?${query}`);
    },
    initialPageParam: '',
    getNextPageParam: (last) => last.next ?? undefined,
  });
}

/**
 * Something done in the company. What it moved comes back by the live line; `then` reads again what
 * this screen needs at once. An error is said, unless the screen says it itself.
 */
export function useDo<I, O = unknown>(
  job: (path: string, input: I) => Promise<O>,
  {
    then = [],
    quiet = false,
    soon = false,
    line,
  }: {
    then?: string[];
    quiet?: boolean;
    /** It is done as soon as the server says so: what follows is read again meanwhile. */
    soon?: boolean;
    /** Done one after the other among those of this name: the last one asked is the one that stays. */
    line?: string;
  } = {},
) {
  const { id, path } = useCompany();
  return useMutation<O, Error, I>({
    mutationFn: (input) => job(path, input),
    ...(line && { scope: { id: `${id}:${line}` } }),
    onSuccess: async () => {
      const read = Promise.all(
        then.map((key) => client.invalidateQueries({ queryKey: [id, key] })),
      );
      if (!soon) await read;
    },
    onError: (error) => {
      // Someone or something moved first: show it as it is now.
      if (error instanceof ApiError && error.status === 409)
        void client.invalidateQueries({ queryKey: [id] });
      if (!quiet) tell(error);
    },
  });
}
export const useWrite = (options?: { quiet?: boolean; then?: string[] }) =>
  useDo<{ ops: OpInput[] }, ChangeJ>((path, input) => call('POST', `${path}/changes`, input), {
    then: ['models', 'records', 'record', 'changes'],
    ...options,
  });
