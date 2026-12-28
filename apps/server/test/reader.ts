import type { Reader } from '../src/platform/reader.ts';

/**
 * Reads in this very process: `for:` what an agent was given calls it, `hello` is for no one. Two of
 * them, and a person chooses.
 */
export function fakeReader() {
  const state = { down: false, slow: 0, read: 0 };
  const reader: Reader = {
    async read({ read }) {
      state.read++;
      if (state.slow) await new Promise((ok) => setTimeout(ok, state.slow));
      if (state.down) throw new Error('down');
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
