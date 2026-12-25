// Stands in for a real agent: speaks ACP to the machine and MCP to the server, as one does. What it
// does follows who the prompt says it is.
import { createInterface } from 'node:readline';

const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
let door;
let calls = 0;
async function mcp(method, params) {
  const answer = await fetch(door.url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...Object.fromEntries(door.headers.map((h) => [h.name, h.value])),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++calls, method, params }),
  });
  return (await answer.json()).result;
}
const tool = async (name, args = {}) =>
  (await mcp('tools/call', { name, arguments: args })).content[0].text;

async function work(prompt) {
  await mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
  const names = (await mcp('tools/list', {})).tools.map((t) => t.name);
  const read = JSON.parse(await tool('read_case'));
  const fact = (name) => read.facts.find((f) => f.name === name)?.values;
  if (prompt.startsWith('You are Nora')) {
    const { from, text } = fact('message');
    const [person] = JSON.parse(await tool('describe_models'));
    const known = JSON.parse(await tool('search_records', { text: from }));
    if (!known.length)
      await tool('save_record', {
        model: person.id,
        values: { title: from.split('@')[0], email: from },
        sources: { email: { how: 'read', from: 'message' } },
      });
    await tool('publish_result', { what: text });
    return '';
  }
  if (prompt.startsWith('You are Paul')) {
    const { from, subject } = fact('message');
    const body = `About: ${fact('need').what}`;
    await tool('act_send_message', { to: from, subject: `Re: ${subject}`, text: body });
    await tool('publish_result', { summary: 'answered' });
    return '';
  }
  return `I can use ${names.length} tools. You said: ${read.conversation.at(-1).text}`;
}

createInterface({ input: process.stdin }).on('line', async (line) => {
  const m = JSON.parse(line);
  const reply = (result) => send({ id: m.id, result });
  if (m.method === 'initialize') return reply({ protocolVersion: 1 });
  if (m.method === 'session/new') {
    door = m.params.mcpServers[0];
    return reply({ sessionId: 's' });
  }
  if (process.env.SIGNED_OUT)
    return send({ id: m.id, error: { code: -32000, message: 'Authentication required' } });
  const text = await work(m.params.prompt[0].text);
  const update = { sessionUpdate: 'agent_message_chunk', content: { text } };
  if (text) send({ method: 'session/update', params: { sessionId: 's', update } });
  reply({ stopReason: 'end_turn' });
});
