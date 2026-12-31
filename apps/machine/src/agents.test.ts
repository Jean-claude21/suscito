import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { readAgents } from './agents.ts';

it('reads the programs in the order given', () => {
  expect(readAgents({}).map((a) => a.id)).toEqual(['codex']);
  const two = readAgents({
    SUSCITO_AGENTS: 'antigravity, codex,antigravity',
    SUSCITO_COMMAND_ANTIGRAVITY: '["C:/tools/agy.exe","--dangerously-skip-permissions"]',
  });
  expect(two.map((a) => a.id)).toEqual(['antigravity', 'codex']);
  // Its place may change, not what holds it.
  expect(two[0]!.program.command).toBe('C:/tools/agy.exe');
  expect(two[0]!.program.args).not.toContain('--dangerously-skip-permissions');
});

it('takes a program it does not know, once told how to start it', () => {
  expect(
    readAgents({ SUSCITO_AGENTS: 'my-own', SUSCITO_COMMAND_MY_OWN: '["x","acp"]' })[0]!.program,
  ).toEqual({ command: 'x', args: ['acp'] });
  expect(() => readAgents({ SUSCITO_AGENTS: 'my-own' })).toThrow('SUSCITO_COMMAND_MY_OWN');
  expect(() => readAgents({ SUSCITO_COMMAND_CODEX: 'codex acp' })).toThrow('JSON list');
  expect(() => readAgents({ SUSCITO_AGENTS: '../x' })).toThrow('no name');
});

it('Antigravity uses the door, reads its description, and nothing else', () => {
  const { program } = readAgents({ SUSCITO_AGENTS: 'antigravity' })[0]!;
  const door = { ServerName: 'kete_door', ToolName: 'read_case' };
  expect(program.tool!({ name: 'call_mcp_tool', args: door })).toBe('read_case');
  expect(program.tool!({ name: 'call_mcp_tool', args: { ...door, ServerName: 'mail' } })).toBe(
    undefined,
  );
  expect(program.tool!({ name: 'mcp_kete_door_read_case' })).toBe('read_case');
  expect(program.tool!({ name: 'mcp_mail_send' })).toBe(undefined);
  expect(program.tool!({ name: 'run_command', args: door, title: 'kete_door: read_case' })).toBe(
    undefined,
  );
  const at = join(homedir(), '.gemini/antigravity-suscito/mcp');
  const reads = (Path: unknown) => program.needs!({ name: 'read_file', args: { Path } });
  expect(reads(join(at, 'kete_door/read_case.json'))).toBe(true);
  expect(reads(join(at, 'mail/read.json'))).toBe(false);
  expect(reads(`${at}/kete_door/../../../secret.json`)).toBe(false);
  expect(reads(`${at}/kete_door/.env`)).toBe(false);
  expect(reads(undefined)).toBe(false);
});
