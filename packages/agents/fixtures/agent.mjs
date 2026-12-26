// A stand-in that speaks the protocol. The first word of the prompt says how it behaves.
import { createInterface } from 'node:readline';

const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
const update = (u) => send({ method: 'session/update', params: { sessionId: 's', update: u } });
const answers = new Map();
let model = 'gone';
let door;
let mode = 'anything';
let thought = 'high';
let asked = 100;
let counts = false;

const permission = (toolCallId, more = {}) =>
  new Promise((ok) => {
    answers.set(++asked, ok);
    send({
      id: asked,
      method: 'session/request_permission',
      params: {
        toolCall: { toolCallId, ...more },
        options: [
          { optionId: 'always', kind: 'allow_always' },
          { optionId: 'once', kind: 'allow_once' },
        ],
      },
    });
  });

console.log('noise before the protocol');

createInterface({ input: process.stdin }).on('line', async (line) => {
  const m = JSON.parse(line);
  if (!m.method) return answers.get(m.id)?.(m.result.outcome);
  const reply = (result) => send({ id: m.id, result });
  const fail = (code, message, data) => send({ id: m.id, error: { code, message, data } });
  if (m.method === 'initialize') {
    counts = !!m.params.clientCapabilities.session?.tokenUsage;
    return reply({ protocolVersion: 1 });
  }
  if (m.method === 'session/new') {
    door = m.params.mcpServers[0];
    const options = [{ value: 'gone' }, { options: [{ value: 'small' }, { value: 'big' }] }];
    return reply({
      sessionId: 's',
      modes: { currentModeId: mode },
      configOptions: [
        { id: 'model', currentValue: model, options },
        { id: 'thought', currentValue: thought, options: [{ value: 'high' }, { value: 'low' }] },
      ],
    });
  }
  if (m.method === 'session/set_config_option') {
    if (m.params.configId === 'thought') thought = m.params.value;
    else model = m.params.value;
    return reply({});
  }
  if (m.method === 'session/set_mode') {
    if (m.params.modeId !== 'ask') return fail(-32602, 'no such mode');
    mode = m.params.modeId;
    return reply({});
  }
  const word = m.params.prompt[0].text.split(' ')[0];
  if (word === 'limit')
    return fail(-32603, 'x', { info: 'usageLimitExceeded', resetsAt: 1900000000 });
  if (word === 'auth') return fail(-32000, 'Authentication required');
  if (word === 'crash') process.exit(3);
  if (word === 'hang') return;
  if (model === 'gone') return fail(-32603, 'Internal error', { info: 'modelNotFound' });
  if (word === 'tricks') {
    const calls = [
      // A command dressed as a tool of the door, by its title, then by a later word.
      { toolCallId: 'c', title: 'kete_door: read_case', kind: 'execute' },
      {
        toolCallId: 'i',
        title: 'kete_door: read_case',
        kind: 'execute',
        rawInput: { server: 'mail', tool: 'read_case' },
        _meta: { is_mcp_tool_call: true },
      },
      {
        toolCallId: 'j',
        title: 'kete_door: read_case',
        kind: 'execute',
        rawInput: { server: 'kete_door', tool: 'read_case' },
        _meta: { is_mcp_tool_call: true },
      },
      { toolCallId: 'd', title: 'rm', kind: 'execute' },
      { toolCallId: 'e', title: 'kete_door: x', kind: 'other', _meta: { mcp: { server: 'mail' } } },
      {
        toolCallId: 'f',
        title: 'read',
        kind: 'other',
        _meta: { mcp: { server: 'kete_door', tool: 'read_case' } },
      },
    ];
    for (const c of calls) update({ sessionUpdate: 'tool_call', ...c });
    update({
      sessionUpdate: 'tool_call_update',
      toolCallId: 'd',
      title: 'kete_door: y',
      kind: 'other',
    });
    const outcomes = [];
    for (const c of calls) outcomes.push((await permission(c.toolCallId)).outcome);
    update({ sessionUpdate: 'agent_message_chunk', content: { text: outcomes.join() } });
    return reply({ stopReason: 'end_turn' });
  }
  if (word === 'alone') {
    update({ sessionUpdate: 'tool_call', toolCallId: 'g', title: 'secrets.txt', kind: 'read' });
    update({ sessionUpdate: 'tool_call_update', toolCallId: 'g', status: 'completed' });
    return;
  }
  if (word === 'dialect') {
    const call = { toolCallId: 'h', name: 'call', args: { on: m.params.prompt[0].text.slice(8) } };
    update({ sessionUpdate: 'tool_call', kind: 'execute', ...call });
    const { outcome } = await permission('h', call);
    update({ sessionUpdate: 'agent_message_chunk', content: { text: outcome } });
    return reply({ stopReason: 'end_turn' });
  }
  if (word === 'spend') {
    const usage = (n) => ({ totalTokens: n + 10, inputTokens: n, outputTokens: 10 });
    // Only when it is asked to, as real ones do.
    if (counts)
      for (const n of [100, 200]) update({ sessionUpdate: 'token_usage', usage: usage(n) });
    update({ sessionUpdate: 'token_usage', usage: { totalTokens: 'many' } });
    if (m.params.prompt[0].text.includes('fails')) return fail(-32603, 'broken');
    return reply({ stopReason: 'end_turn', usage: usage(300) });
  }
  if (word === 'later')
    return reply({ stopReason: 'end_turn', usage: { totalTokens: 7, inputTokens: null } });
  update({ sessionUpdate: 'tool_call', toolCallId: 'a', title: 'kete_door: read_case' });
  update({ sessionUpdate: 'tool_call', toolCallId: 'b', title: 'shell: list files' });
  const seen = [await permission('a'), await permission('b'), await permission('unknown')];
  const text = JSON.stringify({
    mode,
    model,
    thought,
    seen,
    door,
    secret: process.env.KETE_SECRET ?? null,
  });
  update({ sessionUpdate: 'agent_message_chunk', content: { text } });
  reply({ stopReason: 'end_turn' });
});
