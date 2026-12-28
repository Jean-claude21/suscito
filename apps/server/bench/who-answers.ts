// The fifty questions of spec 035, read by the real service with the code of the application.
//   READER_KEY=… node apps/server/bench/who-answers.ts [model] [unseen]
import { readFileSync } from 'node:fs';
import { type Given, questionOf, type Reading, type Verdict, verdictOf } from '@kete/work';
import { httpReader } from '../src/platform/reader.ts';

type Want = 'quiet' | 'none' | { one: string } | { several: string[] } | { elsewhere: string };
interface Asked {
  in: string;
  say: string;
  before?: [string, string][];
  want: Want;
}
interface Told {
  name: string;
  role: string;
  given: [Given['kind'], string][];
}
const all = JSON.parse(
  readFileSync(new URL('../../../specs/035-who-answers/questions.json', import.meta.url), 'utf8'),
) as {
  companies: Record<string, { here: Told[]; elsewhere: Told[] }>;
  questions: Asked[];
  /** Written after the words of the question were settled, to check that they hold elsewhere. */
  unseen: Asked[];
};
const { companies } = all;
const questions = process.argv[3] === 'unseen' ? all.unseen : all.questions;
const model = process.argv[2] ?? 'gemini-3.5-flash-lite';
const reader = httpReader({ key: process.env.READER_KEY!, model, within: 20_000 });

const readingOf = (q: Asked): Reading => ({
  by: q.in === 'clinic' ? 'Ann' : 'Awa',
  text: q.say,
  before: (q.before ?? []).map(([by, text]) => ({ by, text })),
  people: q.in === 'clinic' ? ['Ann', 'Bob'] : ['Awa', 'Claire'],
  candidates: (['here', 'elsewhere'] as const).flatMap((at) =>
    companies[q.in]![at].map((a) => ({
      id: a.name,
      name: a.name,
      here: at === 'here',
      given: [
        { kind: 'job' as const, name: a.role },
        ...a.given.map(([kind, name]) => ({ kind, name })),
      ],
    })),
  ),
});
const said = (v: Verdict): Want => {
  if (v.to === 'no one') return 'quiet';
  const who = v.who.map((w) => w.id);
  if (!who.length) return 'none';
  if (v.to === 'elsewhere') return { elsewhere: who.join(' + ') };
  return who.length === 1 ? { one: who[0]! } : { several: who };
};
const same = (a: Want) =>
  JSON.stringify(typeof a === 'object' && 'several' in a ? [...a.several].sort() : a);

const times: number[] = [];
const taken = { given: 0, written: 0 };
let good = 0;
const left = [...questions];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let q; (q = left.shift());) {
      const reading = readingOf(q);
      const from = performance.now();
      const got = await reader
        .read(questionOf(reading), (t) => {
          taken.given += t.given;
          taken.written += t.written;
        })
        .then((raw) => said(verdictOf(reading, raw)))
        .catch((error: Error) => error.message as Want);
      times.push(performance.now() - from);
      if (same(got) === same(q.want)) good++;
      else console.log(`✗ ${q.say}\n   ${same(q.want)} expected, ${same(got)}`);
    }
  }),
);
times.sort((a, b) => a - b);
const at = (part: number) => Math.round(times[Math.floor(part * (times.length - 1))]!);
console.log(
  `${model}: ${good}/${questions.length}; half in ${at(0.5)} ms, nine in ten in ${at(0.9)} ms, at most ${at(1)} ms;`,
  `${Math.round(taken.given / questions.length)} tokens read and ${Math.round(taken.written / questions.length)} written for each`,
);
