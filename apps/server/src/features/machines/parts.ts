// What a tool answers, in parts that any program reads whole.
import { type Tool, type ToolAnswer, read } from '@kete/work';
import { z } from 'zod';

/**
 * Bytes in one answer. Beyond some ten thousand, a program may put the answer in a file and ask to
 * open it: this door gives no file, and the agent stops there without a word.
 */
export const PART = 8000;
/** All that is held for all the work in progress: the oldest leaves first. */
const HELD = 64 * 2 ** 20;
const HOUR = 3_600_000;

export const READ_MORE: Tool = {
  name: 'read_more',
  description:
    'Gives another part of a long answer. An answer in several parts says so at its end, with what to give here.',
  inputSchema: {
    type: 'object',
    properties: { answer: { type: 'string' }, part: { type: 'integer', minimum: 1 } },
    required: ['answer', 'part'],
  },
};
const More = z.object({ answer: z.string().max(40), part: z.coerce.number().int().min(1) });

/** Cut where a line ends, else between two words, and never inside a sign. */
export function parts(text: string, most = PART): string[] {
  const all: string[] = [];
  let rest = text;
  while (Buffer.byteLength(rest) > most) {
    let end = Math.min(rest.length, most);
    while (Buffer.byteLength(rest.slice(0, end)) > most)
      end -= Math.max(1, Math.ceil((Buffer.byteLength(rest.slice(0, end)) - most) / 4));
    const near = Math.floor(end * 0.8);
    const line = rest.lastIndexOf('\n', end - 1) + 1;
    const word = rest.lastIndexOf(' ', end - 1) + 1;
    if (line > near) end = line;
    else if (word > near) end = word;
    else if (/[\uD800-\uDBFF]/.test(rest[end - 1]!)) end--;
    all.push(rest.slice(0, end));
    rest = rest.slice(end);
  }
  return [...all, rest];
}

/** Held in memory, for the time of a work: what is lost is asked for again. */
export function createParts() {
  const held = new Map<string, { run: string; at: number; all: string[]; size: number }>();
  let size = 0;
  let count = 0;
  const drop = (id: string) => {
    size -= held.get(id)!.size;
    held.delete(id);
  };
  const show = (id: string, all: string[], n: number) => {
    const next =
      n < all.length
        ? `There is more: call \`read_more\` with answer "${id}" and part ${n + 1}, as far as you need.`
        : 'This is the last.';
    return `${all[n - 1]!}\n\n[Part ${n} of ${all.length}. ${next}]`;
  };
  return {
    cut(run: string, answer: ToolAnswer): ToolAnswer {
      const { after } = answer;
      if (after) return { ...answer, after: async () => this.cut(run, await after()) };
      if (Buffer.byteLength(answer.text) <= PART) return answer;
      const all = parts(answer.text);
      const id = `a${++count}`;
      const now = Date.now();
      held.set(id, { run, at: now, all, size: Buffer.byteLength(answer.text) });
      size += held.get(id)!.size;
      for (const [old, { at }] of held) {
        if (old === id || (size <= HELD && now - at < HOUR)) break;
        drop(old);
      }
      return { ...answer, text: show(id, all, 1) };
    },
    more(run: string, given: unknown): ToolAnswer {
      const { answer, part } = read(More, given);
      const found = held.get(answer);
      // Another work never reads what this one was answered.
      if (found?.run !== run)
        return { text: 'This is no longer held. Look it up again.', refused: true };
      if (part > found.all.length)
        return { text: `There are ${found.all.length} parts.`, refused: true };
      return { text: show(answer, found.all, part) };
    },
  };
}
