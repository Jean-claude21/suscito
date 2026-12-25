// A stand-in that speaks the protocol. The first word of the prompt says how it behaves.
import { createInterface } from 'node:readline';

const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
const update = (u) => send({ method: 'session/update', params: { sessionId: 's', update: u } });
const answers = new Map();
let model = 'gone';
let door;
let asked = 100;

const permission = (toolCallId) =>
  new Promise((ok) => {
    answers.set(++asked, ok);
    send({
      id: asked,
      method: 'session/request_permission',
      params: {
        toolCall: { toolCallId },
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
  if (m.method === 'initialize') return reply({ protocolVersion: 1 });
  if (m.method === 'session/new') {
    door = m.params.mcpServers[0];
    const options = [{ value: 'gone' }, { options: [{ value: 'small' }, { value: 'big' }] }];
    return reply({
      sessionId: 's',
      configOptions: [{ id: 'model', currentValue: model, options }],
    });
  }
  if (m.method === 'session/set_config_option') {
    model = m.params.value;
    return reply({});
  }
  const word = m.params.prompt[0].text.split(' ')[0];
  if (word === 'limit')
    return fail(-32603, 'x', { codexErrorInfo: 'usageLimitExceeded', resetsAt: 1900000000 });
  if (word === 'auth') return fail(-32000, 'Authentication required');
  if (word === 'crash') process.exit(3);
  if (word === 'hang') return;
  if (model === 'gone') return fail(-32603, 'Internal error', { codexErrorInfo: 'modelNotFound' });
  update({ sessionUpdate: 'tool_call', toolCallId: 'a', title: 'work: read_case' });
  update({ sessionUpdate: 'tool_call', toolCallId: 'b', title: 'shell: list files' });
  const seen = [await permission('a'), await permission('b'), await permission('unknown')];
  const text = JSON.stringify({ model, seen, door, secret: process.env.KETE_SECRET ?? null });
  update({ sessionUpdate: 'agent_message_chunk', content: { text } });
  reply({ stopReason: 'end_turn' });
});
