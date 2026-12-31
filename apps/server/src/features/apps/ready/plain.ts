import type { FieldInput } from '@kete/base';
import type { Aim } from '@kete/views';
import { build } from '../build.ts';
import { part } from '../part.ts';
import type { AppFileInput } from '../shape.ts';
import type { Locale } from '../words.ts';

/** An application told in a few lines: tables, pages, and one agent with one thing to answer for. */
export interface Plain {
  name: string;
  about: string;
  icon: string;
  tables: { name: string; about: string; fields: FieldInput[] }[];
  pages: [name: string, aim: Aim, table: number][];
  /** What one may ask in one gesture, about which table. */
  asks: [name: string, say: string, table: number, wait?: true][];
  agent: { name: string; role: string };
  work: {
    name: string;
    purpose: string;
    /** Every Monday, or when a record of the first table comes to be so. */
    when: 'monday' | { field: string; value: string };
    fact: string;
    title: string;
    summary: string;
  };
}
export const table = (n: number) => part(n + 1);
const AGENT = part(90);

export const title = (label: string): FieldInput => ({
  kind: 'text',
  key: 'title',
  label,
  required: true,
});
export const step = (label: string, options: string[]): FieldInput => ({
  kind: 'choice',
  key: 'step',
  label,
  options,
  required: true,
  step: true,
  start: { value: options[0]! },
});
export const who = (label: string): FieldInput => ({ kind: 'who', key: 'who', label });
export const date = (key: string, label: string): FieldInput => ({ kind: 'date', key, label });
export const long = (key: string, label: string): FieldInput => ({
  kind: 'text',
  key,
  label,
  long: true,
});

export const plain =
  (told: Record<Locale, Plain>) =>
  (locale: Locale): AppFileInput => {
    const { tables, pages, asks, agent, work, ...app } = told[locale];
    return build(
      {
        ...app,
        holder: AGENT,
        models: tables.map(({ about, ...t }, n) => ({ ...t, id: table(n), description: about })),
        agents: [{ id: AGENT, definition: agent }],
        attributions: [
          {
            definition: {
              name: work.name,
              purpose: work.purpose,
              holder: { kind: 'agent', id: AGENT },
              wake: {
                start:
                  work.when === 'monday'
                    ? { on: 'time', every: 'week', days: [1], hour: 9, zone: 'UTC' }
                    : {
                        on: 'record',
                        model: table(0),
                        field: work.when.field,
                        where: [{ field: work.when.field, is: 'equal', value: work.when.value }],
                      },
              },
              result: {
                fact: work.fact,
                title: work.title,
                fields: [
                  { kind: 'text', key: 'summary', label: work.summary, long: true, required: true },
                ],
              },
            },
          },
        ],
        tasks: asks.map(([name, say, n, wait = false], i) => ({
          id: part(200 + i),
          model: table(n),
          name,
          say,
          wait,
        })),
        pages: pages.map(([name, aim, table]) => ({ name, aim, table })),
      },
      locale,
    );
  };
