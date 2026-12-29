import type { Reader } from '../src/platform/reader.ts';

/**
 * Reads in this very process: `for:` what an agent was given calls it, `hello` is for no one. Two of
 * them, and a person chooses. Asked to write, it says again what it was told.
 */
export function fakeReader() {
  const state = { down: false, slow: 0, read: 0 };
  const reader: Reader = {
    async read({ read, shape }) {
      state.read++;
      if (state.slow) await new Promise((ok) => setTimeout(ok, state.slow));
      if (state.down) throw new Error('down');
      const asked = Object.keys((shape as { properties: object }).properties);
      const last = read.split('\n').at(-1)!;
      if (asked.includes('mission')) {
        const now = read.split('# Its instructions now\n')[1]?.split('\n\n# What')[0];
        return {
          mission: [now, last].filter(Boolean).join('\n\n'),
          steps: '1. Read the message\n2. Answer it',
          done: '- The person has an answer',
          never: '- Promise a date',
          examples: '',
        };
      }
      if (asked.includes('tables'))
        return {
          language: 'en',
          name: last.split(':')[0]!,
          about: last,
          icon: 'box',
          tables: [
            {
              name: `${last.split(':')[0]}, orders`,
              fields: [
                { name: 'State', kind: 'steps', options: ['To order', 'Ordered', 'Received'] },
                { name: 'Expected', kind: 'date' },
              ],
            },
          ],
          pages: [
            { name: 'Home', aim: 'home', table: '' },
            { name: 'Orders', aim: 'steps', table: '' },
          ],
        };
      if (asked.includes('measure')) {
        // `Sales: ten sold by 2030-06-30`: the table first, when there is one.
        const [table, wanted] = last.includes(': ') ? last.split(': ') : ['', last];
        // It counts what reached the last choice of its first field with choices.
        const known = read
          .split('\n')
          .find((l) => table && l.toLowerCase().startsWith(`${table.toLowerCase()}: `));
        const [, field, choices] = /([^;:]+) \(choices: ([^)]+)\)/.exec(known ?? '') ?? [];
        return {
          language: 'en',
          text: wanted,
          kind: 'commitment',
          side: 'at_least',
          target: Number(/\d+/.exec(wanted!)?.[0] ?? NaN) || null,
          unit: 'done',
          by: /\d{4}-\d\d-\d\d/.exec(last)?.[0] ?? null,
          table,
          measure: 'count',
          only: field ? [{ field: field.trim(), values: [choices!.split(' / ').at(-1)!] }] : [],
          lever: 'Call three people a week',
        };
      }
      if (asked.includes('about'))
        return { name: last.slice(0, 40), about: `When: ${last}`, text: `1. ${last}` };
      const said = read.split('# The message to sort')[1]!.toLowerCase();
      const [here, elsewhere] = read.split('# People of')[0]!.split('# Agents elsewhere');
      const codes = (part: string) =>
        [...part.matchAll(/^ {2}(A\d+\.\d+) [^:\n]+: (.+)$/gm)]
          .filter(([, , given]) =>
            said
              .split('for:')
              .slice(1)
              .some((w) => given!.toLowerCase().startsWith(w.split(',')[0]!.trim())),
          )
          .map(([, code]) => code);
      return {
        for_agent: !said.includes('hello'),
        here: codes(here!),
        elsewhere: codes(elsewhere!),
      };
    },
  };
  return { reader, state };
}
