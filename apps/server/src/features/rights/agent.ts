import type { Base } from '@kete/base';
import { sees } from '@kete/base';
import type { ToolExtras, Work } from '@kete/work';

/**
 * In a talk, what stands between the question and the answer: what the person does not see, and what
 * the agent does not, with who does. Names only: nothing of what is kept there.
 */
export const limitContext = (base: Base, work: () => Work, publicUrl: string): ToolExtras => ({
  list: () => [],
  call: async () => ({ text: 'There is no such tool here.', refused: true }),
  rules: [
    'What `closed` tells in the case is not for you to work around. Someone asks about a page closed to them: say simply that they do not see it, and give them its address as a link to ask for access. A page closed to you: say so, and name who may answer. Never guess at what it holds.',
  ],
  async about(tx, now) {
    if (!now.asker) return {};
    const { asker, agent, colleagues } = now;
    const all = await base.models(tx, { level: 'manage' });
    if (all.every((m) => sees(now.access, m.id))) return {};
    const own = await work().accessTogether(tx, agent, null);
    const { rows } = await tx.query<{ space: string }>('select kete_space() as space');
    const person = [];
    const mine = [];
    for (const { id, name } of all) {
      if (sees(now.access, id)) continue;
      if (sees(own, id)) {
        person.push({ page: name, ask_there: `${publicUrl}/c/${rows[0]!.space}/base/${id}` });
        continue;
      }
      const who = [];
      for (const other of colleagues)
        if (sees(await work().accessTogether(tx, other, asker), id))
          who.push(other.definition.name);
      // Closed to both: the agent does not know that it is there.
      if (who.length) mine.push({ page: name, ask: who });
    }
    return {
      closed: {
        ...(person.length && { to_the_person_who_asks: person }),
        ...(mine.length && { to_you: mine }),
      },
    };
  },
});
