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

/** The address alone, out of « Name <address> ». */
const address = (from) => /[^\s<>]+@[^\s<>]+/.exec(from)[0];

/** What a person sent back, with their words in it. `SAME`: as it was. */
function reworded(made, wish) {
  if (wish === 'SAME') return made;
  const key =
    'text' in made
      ? 'text'
      : Object.keys(made)
          .filter((k) => typeof made[k] === 'string')
          .at(-1);
  return { ...made, [key]: `${made[key]}${key === 'text' ? '\n' : ' '}${wish}` };
}

async function work(prompt) {
  await mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
  const { tools } = await mcp('tools/list', {});
  const names = tools.map((t) => t.name);
  // The first loop of the starter asks for more than the one of the tests.
  const full =
    'need' in (tools.find((t) => t.name === 'publish_result')?.inputSchema.properties ?? {});
  // Called to look at what was corrected: it writes down the last value they kept.
  if (names.includes('propose_skill_change')) {
    const skill = /^# The skill `(.+)`$/m.exec(prompt)[1];
    const kept = [...prompt.matchAll(/^- (.+): you wrote .*; they kept (.+)$/gm)].at(-1);
    if (!kept) return tool('nothing_to_learn');
    const said = `Always ${kept[1]} ${kept[2]}`;
    const changes = [{ replace: '', with: said }];
    return tool('propose_skill_change', { skill, changes, because: `${said}.` });
  }
  // The same when it followed no skill: it writes the first one.
  if (names.includes('propose_skill')) {
    const kept = [...prompt.matchAll(/^- (.+): you wrote .*; they kept (.+)$/gm)].at(-1);
    const work = /^# The work you did: (.+)$/m.exec(prompt)?.[1];
    if (!kept || !work) return tool('nothing_to_learn');
    const text = `1. ${kept[1]} ${kept[2]}`;
    const about = `For this work: ${work}`;
    return tool('propose_skill', { name: `How to ${work}`, about, text, because: `${text}.` });
  }
  const read = JSON.parse(await tool('read_case'));
  // It comes back as it had said it would.
  const back = /^You had chosen to come back now, for this: (.+)$/m.exec(prompt)?.[1];
  if (back && !names.includes('publish_result')) return `Here I am: ${back}`;
  // An attribution that says what to do: a tool a line, until it comes back.
  const todo = [...prompt.matchAll(/^DO (\w+) (.+)$/gm)];
  if (todo.length) {
    const made = read.what_you_had_made;
    // `RECORD`: what it was woken for. `FILE`: the document it has just made.
    const record = read.facts.find((f) => f.name === 'record_moved')?.values.record;
    let file;
    // `"KNOWN"`: the last number that the skill it has just opened says.
    let known;
    for (const [, name, input] of todo) {
      if (name === 'open_skill') {
        known = (await tool(name, JSON.parse(input))).match(/\d+/g).at(-1);
        continue;
      }
      const given = JSON.parse(
        input.replaceAll('RECORD', record).replaceAll('FILE', file).replaceAll('"KNOWN"', known),
      );
      const mine = made && Object.keys(given).every((k) => k in made);
      if (!(back && name === 'come_back'))
        file =
          /"file":"([^"]+)"/.exec(
            await tool(name, mine ? reworded(made, read.answer_from_a_person.answer) : given),
          )?.[1] ?? file;
    }
    return '';
  }
  const fact = (name) => read.facts.find((f) => f.name === name)?.values;
  if (prompt.startsWith('You are Nora') && fact('message')) {
    const { from: sender, text } = fact('message');
    const from = address(sender);
    const [person] = JSON.parse(await tool('describe_models'));
    const known = JSON.parse(await tool('search_records', { text: from }));
    let contact = known[0]?.id;
    if (!contact)
      contact = JSON.parse(
        await tool('save_record', {
          model: person.id,
          values: { title: from.split('@')[0], email: from },
          sources: { email: { how: 'read', from: 'message' } },
        }),
      ).record;
    await tool(
      'publish_result',
      full ? { need: text, contact, missing: 'nothing' } : { what: text },
    );
    return '';
  }
  if (/^You are (Paul|Basile)/.test(prompt) && fact('message')) {
    const { from, subject } = fact('message');
    const about = fact('need')?.what ?? fact('request').need;
    const remark = read.answer_from_a_person?.answer;
    const body = `About: ${about}${remark ? `\n${remark}` : ''}`;
    await tool('act_send_message', {
      to: address(from),
      subject: `Re: ${subject || 'your message'}`,
      text: body,
    });
    await tool('publish_result', { summary: 'answered' });
    return '';
  }
  // The hour of a briefing: what waits, what moved, or nothing worth saying.
  if (names.includes('what_changed')) {
    const news = JSON.parse(await tool('what_changed'));
    const judged = read.conversation.filter((m) => m.they_found_it).map((m) => m.they_found_it);
    const points = [
      ...news.waits_for_them.map((w) => ({
        label: w.title,
        tone: 'waits',
        about: { kind: 'request', id: w.id },
      })),
      ...news.cases.map((c) => ({
        label: c.title,
        detail: c.what.map((w) => w.what).join(', '),
        about: { kind: 'case', id: c.id },
        offers: ['Relancer'],
      })),
      ...news.records.flatMap((m) =>
        m.latest.map((r) => ({
          label: `${m.model}: ${r.title}`,
          detail: r.what,
          about: { kind: 'record', id: r.id },
        })),
      ),
    ].slice(0, 7);
    const watching = prompt.includes('# Something moved');
    const wrong = points.filter((p) => /wrong/i.test(p.label));
    if (watching ? !wrong.length : !points.length) {
      await tool('stay_silent');
      return '';
    }
    const shown = watching ? [{ ...wrong[0], tone: 'wrong', offers: ['Relancer'] }] : points;
    const piece = { kind: 'points', points: shown };
    const told = await tool('show', { piece });
    return `Told: ${told.startsWith('It is shown')}. Judged: ${judged.join(', ') || 'never'}.`;
  }
  // Not named among several: it listens.
  if (names.includes('stay_silent')) {
    await tool('stay_silent', {});
    return 'I have nothing to add.';
  }
  // Called again with what a person answered.
  const answer = read.answer_from_a_person?.answer;
  const made = read.what_you_had_made;
  if (made && Array.isArray(made)) {
    const [{ values, ...of }] = made;
    await tool('save_record', { ...of, values: reworded(values, answer) });
    return 'Another version.';
  }
  if (made?.input) {
    const input = reworded(JSON.parse(made.input), answer);
    return tool('use_tool', { connection: made.connection, tool: made.tool, input });
  }
  if (made) return tool('act_send_message', reworded(made, answer));
  if (answer) return `I received: ${answer}`;
  // Asked for a tool by its name: used, and its answer said as it is.
  const use = /^(?:@\w+ )?USE (\w+) (.+)$/.exec(read.conversation?.at(-1)?.text ?? '');
  if (use) return tool(use[1], JSON.parse(use[2]));
  // In a conversation, whatever file is given is read, then summed up in a document.
  if (read.files) {
    const said = [];
    for (const f of read.files.filter((f) => f.type !== 'text/markdown'))
      said.push(`- **${f.name}**: ${await tool('read_file', { file: f.id })}`);
    await tool('write_file', { name: 'Summary.md', text: `# Summary\n\n${said.join('\n')}` });
    return `Here is what I read:\n\n${said.join('\n')}`;
  }
  return `I can use ${names.length} tools. You said: ${(read.thread ?? read.conversation).at(-1).text}`;
}

createInterface({ input: process.stdin }).on('line', async (line) => {
  const m = JSON.parse(line);
  const reply = (result) => send({ id: m.id, result });
  if (m.method === 'initialize') return reply({ protocolVersion: 1 });
  if (m.method === 'session/new') {
    door = m.params.mcpServers[0];
    return reply({ sessionId: 's' });
  }
  const usage = { totalTokens: 1200, inputTokens: 1000, outputTokens: 200 };
  send({
    method: 'session/update',
    params: { sessionId: 's', update: { sessionUpdate: 'token_usage', usage } },
  });
  if (process.env.SIGNED_OUT)
    return send({ id: m.id, error: { code: -32000, message: 'Authentication required' } });
  const limit = () =>
    send({ id: m.id, error: { code: -32603, message: 'usage limit', data: { resetsAt: 1.9e9 } } });
  if (process.env.LIMIT === '1') return limit();
  if (process.env.LIMIT) {
    const call = { toolCallId: 'a', title: 'kete_door: read_case' };
    send({ method: 'session/update', params: { update: { sessionUpdate: 'tool_call', ...call } } });
    await mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
    await tool('read_case');
    return limit();
  }
  // Writes as a real one does: a word after another.
  const said = [...m.params.prompt[0].text.matchAll(/"text":"([^"]*)"/g)].at(-1)?.[1] ?? '';
  const slow = /^(?:@\w+ )?SLOW (.+)/.exec(said)?.[1];
  if (slow && !m.params.prompt[0].text.includes('stay_silent')) {
    for (const word of slow.split(' ')) {
      const update = { sessionUpdate: 'agent_message_chunk', content: { text: `${word} ` } };
      send({ method: 'session/update', params: { sessionId: 's', update } });
      await new Promise((ok) => setTimeout(ok, 250));
    }
    return reply({ stopReason: 'end_turn' });
  }
  const text = await work(m.params.prompt[0].text);
  const update = { sessionUpdate: 'agent_message_chunk', content: { text } };
  if (text) send({ method: 'session/update', params: { sessionId: 's', update } });
  reply({ stopReason: 'end_turn' });
});
