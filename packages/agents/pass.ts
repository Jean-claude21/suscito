import { spawn } from 'node:child_process';
import { connect, RpcError } from './rpc.ts';

export interface Program {
  command: string;
  args: string[];
  /** Added to the few variables a program needs to start. Nothing else of ours is passed on. */
  env?: Record<string, string>;
  /** Names of variables of this machine it may read, beyond the usual ones: where it keeps its sign-in. */
  keeps?: string[];
  /** The mode in which it asks before it acts. Without it, whatever mode it starts in. */
  mode?: string;
  /** What it is set to for this work, among what it offers: how long it thinks, for one. */
  settings?: Record<string, string>;
  /**
   * Agents do not all announce a tool the same way. Gives the name of the tool when the call is one of
   * the door; judged on what the program itself writes, never on words its model chose.
   */
  tool?(call: ToolCall): string | undefined;
  /** Something of its own it needs in order to use the door, and that shows it nothing else. */
  needs?(call: ToolCall): boolean;
}

export interface ToolCall {
  toolCallId?: string;
  title?: string;
  kind?: string;
  status?: string;
  /** The program's own name for the tool, and what it is called with. */
  name?: string;
  args?: Record<string, unknown>;
  rawInput?: Record<string, unknown>;
  _meta?: { is_mcp_tool_call?: boolean; mcp?: { server?: string; tool?: string } } | null;
}

export interface PassInput {
  program: Program;
  /** An empty folder: the agent has no file to read here. */
  cwd: string;
  /** The only door it is given. */
  door: { url: string; token: string };
  prompt: string;
  /** Models to try, best first. Without one, or when none is offered, the agent's own choice. */
  models?: string[];
  minutes?: number;
  /** This same program, started ahead. It is used up by this pass. */
  ready?: Ready;
  signal?: AbortSignal;
  onStep?: (step: Step) => void;
}
export type Step = { kind: 'tool'; name: string; ours: boolean } | { kind: 'text'; text: string };

/** Tokens, as the program counts them. The input holds what was read again. */
export interface Used {
  total: number;
  input?: number;
  output?: number;
  cached?: number;
}

export type PassEnd = (
  | { how: 'done'; said: string }
  /** The subscription reached its limit; `until` when the agent says so. */
  | { how: 'limit'; said: string; until?: Date }
  /** The person must sign in again on their machine. */
  | { how: 'signed_out'; said: string }
  | { how: 'error'; said: string; problem: string }
) & {
  /** Absent when the program does not say. */
  used?: Used;
};

/**
 * The name of the door: the permission gate lets its tools through, and only those. The person may have
 * servers of their own in the same program: none would be called this.
 */
export const DOOR = 'kete_door';

const KEPT = [
  'PATH',
  'Path',
  'HOME',
  'LANG',
  'USER',
  'TMPDIR',
  'SystemRoot',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'TEMP',
  'TMP',
  'HOMEDRIVE',
  'HOMEPATH',
  'ComSpec',
  'PATHEXT',
];

/** What an agent does by itself, outside any door. A title never makes up for one of these. */
const OWN = ['execute', 'edit', 'delete', 'move', 'fetch', 'read', 'search'];

interface SessionOption {
  id: string;
  currentValue?: unknown;
  options?: { value?: string; options?: { value: string }[] }[];
}
interface Counted {
  totalTokens?: number;
  inputTokens?: number | null;
  outputTokens?: number | null;
  cachedReadTokens?: number | null;
}
interface Update {
  sessionUpdate: string;
  /** What one call to the model consumed. */
  usage?: Counted;
  content?: { text?: string };
}

/** The usual ways to announce a tool of a server. What the program marks counts before the title. */
function usual({ kind, title, rawInput, _meta }: ToolCall): string | undefined {
  if (_meta?.mcp) return _meta.mcp.server === DOOR ? _meta.mcp.tool : undefined;
  if (_meta?.is_mcp_tool_call && rawInput?.server)
    return rawInput.server === DOOR ? String(rawInput.tool) : undefined;
  if (OWN.includes(kind ?? '')) return undefined;
  return title?.startsWith(`${DOOR}: `) ? title.slice(DOOR.length + 2) : undefined;
}

type Rpc = ReturnType<typeof connect>;
/** A program that is started and knows nothing of any work yet. It serves once. */
export interface Ready {
  program: Program;
  rpc: Rpc;
  handlers: Parameters<typeof connect>[2];
  /** Settles once it has introduced itself. */
  met: Promise<{ protocolVersion: number }>;
  stop(): void;
}

/** Starts a program ahead of its work: that is a wait less for whoever asks. */
export function start(program: Program, cwd: string): Ready {
  const env = Object.fromEntries(
    [...KEPT, ...(program.keeps ?? [])].flatMap((k) =>
      process.env[k] === undefined ? [] : [[k, process.env[k]!]],
    ),
  );
  const child = spawn(program.command, program.args, {
    cwd,
    env: { ...env, ...program.env },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child.stderr.resume();
  const handlers: Ready['handlers'] = { asked: () => undefined, told: () => {} };
  const rpc = connect(child.stdout, child.stdin, {
    asked: (method, params) => handlers.asked(method, params),
    told: (method, params) => handlers.told(method, params),
  });
  child.on('error', (error) => rpc.close(error));
  child.on('exit', (code) => rpc.close(new Error(`the agent stopped (${code ?? 'killed'})`)));
  const met = rpc.call<{ protocolVersion: number }>('initialize', {
    protocolVersion: 1,
    clientCapabilities: {
      fs: { readTextFile: false, writeTextFile: false },
      terminal: false,
      // It says what each call to its model consumed, if it can.
      session: { tokenUsage: {} },
    },
    clientInfo: { name: 'kete', version: '0.1.0' },
  });
  // Whoever takes it hears of its failure; nobody may.
  met.catch(() => {});
  return { program, rpc, handlers, met, stop: () => void child.kill() };
}

/** Runs one pass from start to end, in its own process. It never throws: it says how it ended. */
export async function runPass(input: PassInput): Promise<PassEnd> {
  const used: Used = { total: 0 };
  const end = await go(input, used);
  return used.total ? { ...end, used } : end;
}

/** Adds what a program counted. What it leaves out stays unknown. */
export function count(used: Used, more: Counted | undefined | null) {
  if (!Number.isInteger(more?.totalTokens) || more!.totalTokens! <= 0) return;
  used.total += more!.totalTokens!;
  const parts = {
    input: 'inputTokens',
    output: 'outputTokens',
    cached: 'cachedReadTokens',
  } as const;
  for (const [ours, theirs] of Object.entries(parts) as [keyof typeof parts, keyof Counted][]) {
    const n = more![theirs];
    if (Number.isInteger(n) && n! >= 0) used[ours] = (used[ours] ?? 0) + n!;
  }
}

async function go(input: PassInput, used: Used): Promise<PassEnd> {
  const { program } = input;
  let said = '';
  if (input.signal?.aborted) {
    input.ready?.stop();
    return { how: 'error', said, problem: 'stopped' };
  }
  const ready = input.ready ?? start(program, input.cwd);
  const { rpc, handlers } = ready;

  const ofDoor = program.tool ?? usual;
  const calls = new Map<string, ToolCall>();
  const allowed = new Set<string>();
  Object.assign(handlers, {
    asked(method, params) {
      if (method !== 'session/request_permission') return undefined;
      const asked = params.toolCall as ToolCall;
      // The usual request does not name the tool: its call, announced just before, does.
      const call = program.tool ? asked : { ...asked, ...calls.get(asked.toolCallId ?? '') };
      const options = params.options as { optionId: string; kind: string }[];
      const once = options.find((o) => o.kind === 'allow_once');
      const ours = !!ofDoor(call) || !!program.needs?.(call);
      if (ours && once) allowed.add(asked.toolCallId ?? '');
      return {
        outcome:
          ours && once
            ? { outcome: 'selected', optionId: once.optionId }
            : { outcome: 'cancelled' },
      };
    },
    told(method, params) {
      if (method !== 'session/update') return;
      const u = params.update as Update & ToolCall;
      if (u.toolCallId) {
        // What was first announced stands: a later word cannot turn a command into a tool of ours.
        const known = calls.get(u.toolCallId);
        const call = { ...u, ...known };
        calls.set(u.toolCallId, call);
        const name = ofDoor(call);
        if (!known && !program.needs?.(call))
          input.onStep?.({ kind: 'tool', name: name ?? call.title ?? '?', ours: !!name });
        // It acted without asking: whatever it says next can no longer be trusted. A search by its own
        // provider is the one thing let go: it reads the web, and touches nothing here.
        const own = OWN.includes(call.kind ?? '') && call.kind !== 'search';
        if (!name && own && u.status === 'completed' && !allowed.has(u.toolCallId))
          rpc.close(new Error('left_the_door'));
      }
      if (u.sessionUpdate === 'token_usage') count(used, u.usage);
      if (u.sessionUpdate === 'agent_message_chunk' && u.content?.text) {
        said += u.content.text;
        input.onStep?.({ kind: 'text', text: u.content.text });
      }
    },
  } satisfies Ready['handlers']);
  const timer = setTimeout(() => rpc.close(new Error('too_long')), (input.minutes ?? 15) * 60_000);
  const stop = () => rpc.close(new Error('stopped'));
  input.signal?.addEventListener('abort', stop, { once: true });

  try {
    const { protocolVersion } = await ready.met;
    if (protocolVersion !== 1) return { how: 'error', said, problem: 'protocol' };
    const session = await rpc.call<{
      sessionId: string;
      configOptions?: SessionOption[];
      modes?: { currentModeId: string } | null;
    }>('session/new', {
      cwd: input.cwd,
      mcpServers: [
        {
          type: 'http',
          name: DOOR,
          url: input.door.url,
          headers: [{ name: 'Authorization', value: `Bearer ${input.door.token}` }],
        },
      ],
    });
    const { sessionId } = session;
    // Its person may have told it to accept everything elsewhere: not here.
    const { mode } = program;
    if (mode && session.modes?.currentModeId !== mode)
      await rpc.call('session/set_mode', { sessionId, modeId: mode });
    const offers = (id: string) => session.configOptions?.find((o) => o.id === id);
    const among = (option: SessionOption | undefined) =>
      option?.options?.flatMap((o) => o.options?.map((x) => x.value) ?? o.value ?? []);
    for (const [configId, value] of Object.entries(program.settings ?? {}))
      if (offers(configId)?.currentValue !== value && among(offers(configId))?.includes(value))
        await rpc.call('session/set_config_option', { sessionId, configId, value });
    const choice = offers('model');
    const offered = among(choice);
    const wanted = input.models?.filter((m) => offered?.includes(m)) ?? [];
    // The agent's own choice first when nobody chose, then the others it offers: a default may name
    // a model the subscription no longer has.
    const own = typeof choice?.currentValue === 'string' ? choice.currentValue : undefined;
    const tries = wanted.length
      ? wanted
      : [...new Set([own, ...(offered ?? [])])].filter((m) => m !== undefined);
    for (let i = 0; ; i++) {
      const model = tries[i];
      if (model && model !== (i ? tries[i - 1] : own))
        await rpc.call('session/set_config_option', { sessionId, configId: 'model', value: model });
      try {
        const { stopReason, usage } = await rpc.call<{
          stopReason: string;
          usage?: Counted | null;
        }>('session/prompt', {
          sessionId,
          prompt: [{ type: 'text', text: input.prompt }],
        });
        // Some only count once, at the end.
        if (!used.total) count(used, usage);
        return stopReason === 'end_turn'
          ? { how: 'done', said: said.trim() }
          : { how: 'error', said: said.trim(), problem: stopReason };
      } catch (error) {
        if (!/modelNotFound/i.test(detail(error)) || i + 1 >= tries.length) throw error;
      }
    }
  } catch (error) {
    return readEnd(error, said.trim());
  } finally {
    clearTimeout(timer);
    input.signal?.removeEventListener('abort', stop);
    ready.stop();
  }
}

const detail = (error: unknown) =>
  error instanceof RpcError
    ? `${error.message} ${JSON.stringify(error.data ?? '')}`
    : error instanceof Error
      ? error.message
      : String(error);

/** Tells a limit or a lost sign-in from a failure: they do not call for the same thing. */
function readEnd(error: unknown, said: string): PassEnd {
  const text = detail(error);
  if (/usage.?limit|rate.?limit|quota|resource.?exhausted|too many requests/i.test(text)) {
    const data =
      error instanceof RpcError ? (error.data as Record<string, unknown> | undefined) : undefined;
    const at = Number(data?.resetsAt ?? data?.resets_at);
    // Seconds since 1970, as subscriptions give it.
    return at > 1e9 && at < 1e11
      ? { how: 'limit', said, until: new Date(at * 1000) }
      : { how: 'limit', said };
  }
  if (
    (error instanceof RpcError && error.code === -32000) ||
    /unauthori[sz]ed|sign.?in|log.?in/i.test(text)
  )
    return { how: 'signed_out', said };
  return { how: 'error', said, problem: text.slice(0, 1000) };
}
