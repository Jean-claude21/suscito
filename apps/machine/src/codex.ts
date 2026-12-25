import { createRequire } from 'node:module';
import type { Program } from '@kete/agents';

/** Codex through its ACP adapter, signed in on this machine by its person. */
export const codex = (path?: string): Program => ({
  command: process.execPath,
  args: [createRequire(import.meta.url).resolve('@agentclientprotocol/codex-acp/dist/index.js')],
  env: {
    ...(path ? { CODEX_PATH: path } : {}),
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
});
