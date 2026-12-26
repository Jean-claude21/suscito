import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DOOR, type Program } from '@kete/agents';

/** A program that thinks, signed in on this machine by its person. */
export interface Agent {
  id: string;
  program: Program;
  /** What must be in place before its first pass. */
  prepare?(): Promise<void>;
  /** Whether its person is signed in here. Not said: known at the first pass. */
  signedIn?(): Promise<boolean>;
  /** Signs in from the browser of another device, by a link and a code. */
  signIn?(ask: (asked: { url: string; code: string }) => void, stop: AbortSignal): Promise<boolean>;
}
type Env = Record<string, string | undefined>;

/** Runs a program to its end, giving what it says as it comes. True when it ended well. */
function run(args: string[], env: Env, heard: (text: string) => void, stop?: AbortSignal) {
  return new Promise<boolean>((ok) => {
    const child = spawn(process.execPath, args, {
      env: { ...process.env, ...env, NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      ...(stop && { signal: stop }),
    });
    let text = '';
    const more = (part: Buffer) => heard((text += part.toString()));
    child.stdout.on('data', more);
    child.stderr.on('data', more);
    child.on('error', () => ok(false));
    child.on('close', (code) => ok(code === 0));
  });
}
/** The link and the code in what Codex prints, colours apart. */
export function linkAndCode(text: string): { url: string; code: string } | undefined {
  // eslint-disable-next-line no-control-regex
  const plain = text.replace(/\x1b\[[0-9;]*m/g, '');
  const url = /https:\/\/auth\.openai\.com\/\S+/.exec(plain)?.[0];
  const code = /^\s*([A-Z0-9]{4,5}-[A-Z0-9]{4,5})\s*$/m.exec(plain)?.[1];
  return url && code ? { url, code } : undefined;
}
const codexItself = () => {
  const adapter = createRequire(import.meta.url).resolve(
    '@agentclientprotocol/codex-acp/dist/index.js',
  );
  return createRequire(adapter).resolve('@openai/codex/bin/codex.js');
};

/** Codex, through its adapter. */
const codex = (env: Env): Agent => ({
  signedIn: () => run([codexItself(), 'login', 'status'], env, () => {}),
  signIn(ask, stop) {
    let asked = false;
    return run(
      [codexItself(), 'login', '--device-auth'],
      env,
      (text) => {
        const found = asked ? undefined : linkAndCode(text);
        if (!found) return;
        asked = true;
        ask(found);
      },
      stop,
    );
  },
  id: 'codex',
  program: {
    command: process.execPath,
    args: [createRequire(import.meta.url).resolve('@agentclientprotocol/codex-acp/dist/index.js')],
    keeps: ['CODEX_HOME'],
    mode: 'read-only',
    env: {
      ...(env.CODEX_PATH ? { CODEX_PATH: env.CODEX_PATH } : {}),
      NO_BROWSER: '1',
      INITIAL_AGENT_MODE: 'read-only',
      // No terminal and no web: this agent has one door.
      CODEX_CONFIG: JSON.stringify({
        web_search: 'disabled',
        // Short, well framed work: more thinking only makes people wait.
        model_reasoning_effort: 'medium',
        features: { shell_tool: false, unified_exec: false },
      }),
    },
  },
});

/**
 * Google Antigravity, by its own official server, unmodified: its terms allow another interface over
 * this protocol, and forbid using its sign-in anywhere else. We never read that sign-in.
 */
const antigravity = (): Agent => {
  // Settings of its own, beside those of the person, which stay as they are.
  const folder = 'antigravity-suscito';
  const home = join(homedir(), '.gemini', folder);
  const described = join(home, 'mcp', DOOR);
  return {
    id: 'antigravity',
    program: {
      command: 'agy',
      args: [
        'acp',
        '--process-per-session',
        '--app-data-dir',
        folder,
        '--include-default-customizations=false',
      ],
      mode: 'default',
      // As for Codex: its own setting is made for long work on code.
      settings: { thought_level: 'low' },
      // It calls a tool of a server in two ways, as its model prefers.
      tool: ({ name, args }) => {
        if (name === 'call_mcp_tool' && args?.ServerName === DOOR) return String(args.ToolName);
        const direct = `mcp_${DOOR}_`;
        return name?.startsWith(direct) ? name.slice(direct.length) : undefined;
      },
      // It keeps the description of each tool of the door in a file, and reads it before the first use.
      needs: (call) =>
        call.name === 'read_file' &&
        typeof call.args?.Path === 'string' &&
        /[\\/]\w+\.json$/.test(call.args.Path) &&
        dirname(resolve(call.args.Path)) === described,
    },
    async prepare() {
      await mkdir(home, { recursive: true });
      // Without this it reads any file of the machine without a word.
      const settings = {
        toolPermission: 'strict',
        allowNonWorkspaceAccess: false,
        permissions: {
          allow: [],
          deny: ['command(*)', 'write_file(*)', 'read_url(*)', 'execute_url(*)', 'download_url(*)'],
        },
      };
      await writeFile(join(home, 'settings.json'), JSON.stringify(settings, null, 2));
    },
  };
};

const KNOWN: Record<string, (env: Env) => Agent> = { codex, antigravity };

/**
 * The programs of this machine, in the order they are tried. SUSCITO_AGENTS names them; any other that
 * speaks the protocol works too, once SUSCITO_COMMAND_<NAME> says how to start it, as a JSON list.
 */
export function readAgents(env: Env): Agent[] {
  const ids = (env.SUSCITO_AGENTS ?? 'codex').split(',').map((id) => id.trim());
  return [...new Set(ids)].map((id) => {
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(id)) throw new Error(`SUSCITO_AGENTS: « ${id} » is no name`);
    const variable = `SUSCITO_COMMAND_${id.toUpperCase().replace(/-/g, '_')}`;
    const command = env[variable] === undefined ? undefined : readCommand(variable, env[variable]);
    const known = KNOWN[id]?.(env);
    if (known) {
      // Another place for a known program, never other arguments: they are what holds it.
      if (command) known.program.command = command[0]!;
      return known;
    }
    if (!command) throw new Error(`${variable} must say how to start « ${id} »`);
    return { id, program: { command: command[0]!, args: command.slice(1) } };
  });
}

function readCommand(name: string, text: string): string[] {
  try {
    const list: unknown = JSON.parse(text);
    if (Array.isArray(list) && list.length && list.every((x) => typeof x === 'string')) return list;
  } catch {
    // Said below.
  }
  throw new Error(`${name} must be a JSON list, like ["C:/tools/agent.exe","acp"]`);
}
