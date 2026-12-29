import type { Base } from '@kete/base';
import type { Files } from '@kete/files';
import { pdfOf, unwritten } from '@kete/paper';
import { read, type ToolExtras, type Work } from '@kete/work';
import { z } from 'zod';
import { describe } from './describe.ts';
import { letterhead, papers } from './settings.ts';

const Which = z.object({ record: z.uuid() });

/** An agent makes the document of a record, as a person would from the same screen. */
export const paperTools = (base: Base, files: Files, work: Pick<Work, 'reveal'>): ToolExtras => ({
  list: () => [
    {
      name: 'make_document',
      description:
        'Makes the PDF document of a record, with the head of the organisation: what one gives or sends to someone outside. It joins your answer; to send it, give its id in `files` of the e-mail. Never write such a document by hand. Correct the record first when something in it is wrong: the document says what the record says.',
      inputSchema: {
        type: 'object',
        properties: { record: { type: 'string' } },
        required: ['record'],
      },
    },
  ],
  async call(tx, now, _, raw) {
    const { record } = read(Which, raw);
    const { model } = await base.get(tx, now.access, record);
    const all = await papers(tx);
    const settings = all[model];
    if (!settings) {
      const names = (await base.models(tx, now.access)).filter((m) => all[m.id]).map((m) => m.name);
      return {
        text: `The records of this table have no document. ${names.length ? `These have one: ${names.join(', ')}.` : 'Nobody made one yet.'} A person chooses it in the settings of the application.`,
        refused: true,
      };
    }
    const { rows } = await tx.query<{ name: string; lang: 'fr' | 'en' }>(
      `select name, (select locale from accounts where id = $1) as lang
       from companies where id = kete_space()`,
      [now.run.owner],
    );
    const made = await describe(
      tx,
      { base, files },
      now.access,
      record,
      settings,
      await letterhead(tx, rows[0]!.lang),
      rows[0]!.name,
    );
    const lost = unwritten(made.paper);
    if (lost.length)
      return {
        text: `These letters cannot be written in a document: ${lost.join(' ')}`,
        refused: true,
      };
    await work.reveal(tx, now, [
      { model, record },
      ...(made.forId
        ? [{ model: (await base.get(tx, now.access, made.forId)).model, record: made.forId }]
        : []),
    ]);
    const file = await files.add(tx, {
      name: made.name,
      bytes: await pdfOf(made.paper),
      actor: { kind: 'agent', id: now.agent.id },
    });
    await files.attach(
      tx,
      [file.id],
      [
        { kind: 'case', id: now.run.case },
        { kind: 'run', id: now.run.id },
      ],
    );
    return {
      text: JSON.stringify({
        state: 'made, joined to your answer',
        file: file.id,
        name: file.name,
        for: made.email,
      }),
    };
  },
});
