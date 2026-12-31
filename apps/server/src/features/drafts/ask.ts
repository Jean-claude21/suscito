import type { Question } from '@kete/work';
import { z } from 'zod';

/** How long the longest text of an agent or of a skill is. */
const LONG = 20_000;
export const Asked = z.discriminatedUnion('what', [
  z.object({
    what: z.literal('way'),
    agent: z.uuid(),
    said: z.string().trim().min(3).max(2000),
    /** What is written already: it is completed, not begun again. */
    now: z.string().max(LONG).default(''),
  }),
  z.object({ what: z.literal('skill'), said: z.string().trim().min(3).max(2000) }),
  z.object({ what: z.literal('app'), said: z.string().trim().min(3).max(2000) }),
  z.object({ what: z.literal('goal'), said: z.string().trim().min(3).max(2000) }),
]);
export type Asked = z.infer<typeof Asked>;

/** A list written in one breath gets its lines back: `1. This. 2. That.` */
export function lined(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      if (/^- /.test(line)) return line.replace(/(?<=[.;!?…\])]) - (?=\S)/g, '\n- ');
      if (!/^\d+\. /.test(line)) return line;
      let next = Number(/^\d+/.exec(line)![0]);
      return line.replace(/(?<=\S) (\d+)\. (?=\S)/g, (all, n) => {
        if (Number(n) !== next + 1) return all;
        next++;
        return `\n${n}. `;
      });
    })
    .join('\n');
}
const text = z.string().max(LONG).default('').transform(lined);
export const Way = z.object({
  mission: text,
  steps: text,
  done: text,
  never: text,
  examples: text,
});
export const Skill = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .transform((s) => s.slice(0, 60)),
  about: z.string().transform((s) => s.slice(0, 1000)),
  text: z.string().trim().min(1).max(LONG).transform(lined),
});

const RULES = `- Write every part, name and moment included, in the language of the person's sentence, whatever the language of these rules. Simply, as one would to a colleague. Short sentences.
- Say only what the sentence says or plainly needs. Never invent a price, a date, a name, a rule or a tool: what is missing and matters is left as a few words between square brackets, for the person to fill in.
- Markdown: short lists, each item on its own line, no heading, no bold for decoration.
- The person reads it, corrects it and keeps it, or not. Do not speak to them, do not explain what you did.`;
const strings = (keys: Record<string, string>) => ({
  type: 'object',
  properties: Object.fromEntries(
    // Said first, it holds all that follows to it.
    Object.entries({ language: "The language of the person's sentence.", ...keys }).map(
      ([k, description]) => [k, { type: 'string', description }],
    ),
  ),
  required: ['language', ...Object.keys(keys)],
});
/** Someone waits for it, but knows that it is being written. */
const WITHIN = 30_000;

export const askWay = (
  of: { name: string; role: string; teams: { name: string; purpose: string }[] },
  { said, now }: { said: string; now: string },
): Question => ({
  told: `You write how an agent works: a program that does a job in an organisation, with people. A person says in a sentence what they expect of it. You write its instructions, in five parts. The agent will read them each time it works.
${RULES}
- When instructions are written already, keep what they say, word for word where nothing changes, and add or correct what the sentence asks.
- A part the sentence says nothing of is short, or empty. Examples are empty unless the person gave one.`,
  read: [
    `# The agent\n${of.name}${of.role ? `: ${of.role}` : ''}`,
    ...of.teams.map((t) => `# A team it is in: ${t.name}\n${t.purpose}`),
    now.trim() ? `# Its instructions now\n${now}` : '',
    `# What the person expects\n${said}`,
  ]
    .filter(Boolean)
    .join('\n\n'),
  shape: strings({
    mission: 'What it is there for, in two sentences.',
    steps: 'In which order it works: a numbered list.',
    done: 'What shows that the work is well done: a list.',
    never: 'What it must not do: a list.',
    examples: 'A good result, only if the person gave one.',
  }),
  within: WITHIN,
});

export const askSkill = (said: string): Question => ({
  told: `You write a skill: a method that agents, programs that work in an organisation with people, open when they need it. A person says in a sentence what one must know how to do.
${RULES}`,
  read: `# What one must know how to do\n${said}`,
  shape: strings({
    name: 'What it does, in two to five words, beginning with a verb.',
    about: 'When to use it, in one sentence: an agent chooses to open it by these words.',
    text: 'The method: numbered steps, then what must be checked, then what must be avoided.',
  }),
  within: WITHIN,
});
