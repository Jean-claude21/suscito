import { spawn } from 'node:child_process';
import { connect, RpcError } from './rpc.ts';

export interface Program {
  command: string;
  args: string[];
  /** Added to the few variables a program needs to start. Nothing else of ours is passed on. */
  env?: Record<string, string>;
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
  signal?: AbortSignal;
  onStep?: (step: Step) => void;
}
export type Step = { kind: 'tool'; name: string } | { kind: 'text'; text: string };

export type PassEnd =
  | { how: 'done'; said: string }
  /** The subscription reached its limit; `until` when the agent says so. */
  | { how: 'limit'; said: string; until?: Date }
  /** The person must sign in again on their machine. */
  | { how: 'signed_out'; said: string }
  | { how: 'error'; said: string; problem: string };

/** The name of the door: the permission gate lets its tools through, and only those. */
export const DOOR = 'work';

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
  'CODEX_HOME',
];

interface SessionOption {
  id: string;
  currentValue?: unknown;
  options?: { value?: string; options?: { value: string }[] }[];
}
interface Update {
  sessionUpdate: string;
  toolCallId?: string;
  title?: string;
  content?: { text?: string };
}

/** Runs one pass from start to end, in its own process. It never throws: it says how it ended. */
export async function runPass(input: PassInput): Promise<PassEnd> {
  let said = '';
  if (input.signal?.aborted) return { how: 'error', said, problem: 'stopped' };
  const env = Object.fromEntries(
    KEPT.flatMap((k) => (process.env[k] === undefined ? [] : [[k, process.env[k]!]])),
  );
  const child = spawn(input.program.command, input.program.args, {
    cwd: input.cwd,
    env: { ...env, ...input.program.env },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child.stderr.resume();

  const titles = new Map<string, string>();
  const rpc = connect(child.stdout, child.stdin, {
    asked(method, params) {
      if (method !== 'session/request_permission') return undefined;
      // The request does not name the tool: its call, announced just before, does.
      const { toolCallId } = params.toolCall as { toolCallId: string };
      const options = params.options as { optionId: string; kind: string }[];
      const once = options.find((o) => o.kind === 'allow_once');
      const ours = titles.get(toolCallId)?.startsWith(`${DOOR}: `);
      return {
        outcome:
          ours && once
            ? { outcome: 'selected', optionId: once.optionId }
            : { outcome: 'cancelled' },
      };
    },
    told(method, params) {
      if (method !== 'session/update') return;
      const u = params.update as Update;
      if (u.toolCallId && u.title && !titles.has(u.toolCallId)) {
        titles.set(u.toolCallId, u.title);
        input.onStep?.({ kind: 'tool', name: u.title.replace(`${DOOR}: `, '') });
      }
      if (u.sessionUpdate === 'agent_message_chunk' && u.content?.text) {
        said += u.content.text;
        input.onStep?.({ kind: 'text', text: u.content.text });
      }
    },
  });
  child.on('error', (error) => rpc.close(error));
  child.on('exit', (code) => rpc.close(new Error(`the agent stopped (${code ?? 'killed'})`)));
  const timer = setTimeout(() => rpc.close(new Error('too_long')), (input.minutes ?? 15) * 60_000);
  const stop = () => rpc.close(new Error('stopped'));
  input.signal?.addEventListener('abort', stop, { once: true });

  try {
    const { protocolVersion } = await rpc.call<{ protocolVersion: number }>('initialize', {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: 'kete', version: '0.1.0' },
    });
    if (protocolVersion !== 1) return { how: 'error', said, problem: 'protocol' };
    const session = await rpc.call<{ sessionId: string; configOptions?: SessionOption[] }>(
      'session/new',
      {
        cwd: input.cwd,
        mcpServers: [
          {
            type: 'http',
            name: DOOR,
            url: input.door.url,
            headers: [{ name: 'Authorization', value: `Bearer ${input.door.token}` }],
          },
        ],
      },
    );
    const { sessionId } = session;
    const choice = session.configOptions?.find((o) => o.id === 'model');
    const offered = choice?.options?.flatMap(
      (o) => o.options?.map((x) => x.value) ?? o.value ?? [],
    );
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
        const { stopReason } = await rpc.call<{ stopReason: string }>('session/prompt', {
          sessionId,
          prompt: [{ type: 'text', text: input.prompt }],
        });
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
    child.kill();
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
  if (/usage.?limit|rate.?limit|quota|too many requests/i.test(text)) {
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
