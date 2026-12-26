import type { Access } from '@kete/base';
import { type Database, inSpace, KeteError } from '@kete/core';
import { read, schema, type ToolAnswer } from '@kete/work';
import { z } from 'zod';
import type { Engine } from '../../engine.ts';

const Opening = z.object({
  kind: z.enum(['record', 'case', 'model']),
  id: z.uuid().describe('As a tool gave it to you.'),
});
/** What the page of the person who called must go to. */
export type Opened = z.infer<typeof Opening> & { model?: string };

/** One more tool on a call: they have the application before their eyes. */
export const SCREEN = {
  name: 'open_on_screen',
  description:
    'Opens before the eyes of the person the page of a record, of a case, or the list of the records of a model. Use it as soon as you speak of one.',
  inputSchema: schema(Opening),
};

/** Opens only what both may see: the agent by its access, the person by theirs. */
export async function openOnScreen(
  { db, engine }: { db: Database; engine: Engine },
  who: { space: string; run: string; person: string; access: Access },
  raw: unknown,
): Promise<{ answer: ToolAnswer; open?: Opened }> {
  const { base, work } = engine;
  const { kind, id } = read(Opening, raw);
  const found = await inSpace(
    db,
    who.space,
    async (tx): Promise<Opened | null> => {
      const { agent, run } = await work.current(tx, who.run);
      const { access } = agent.definition;
      if (kind === 'case')
        return (await work.isOpen(tx, 'cases', id, run.case)) ? { kind, id } : null;
      if (kind === 'model') {
        const seen = await Promise.all([access, who.access].map((a) => base.models(tx, a)));
        return seen.every((models) => models.some((m) => m.id === id)) ? { kind, id } : null;
      }
      await base.get(tx, access, id);
      return { kind, id, model: (await base.get(tx, who.access, id)).model };
    },
    { viewer: who.person },
  ).catch((error: unknown) => {
    if (error instanceof KeteError && error.code !== 'run_over') return null;
    throw error;
  });
  return found
    ? { answer: { text: 'It is open before their eyes.' }, open: found }
    : { answer: { text: `There is no such ${kind} they may see.`, refused: true } };
}
