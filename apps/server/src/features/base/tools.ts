import type { Base } from '@kete/base';
import type { Joined, ToolExtras } from '@kete/work';

/** Who works in the talk of a record has it before their eyes, as far as they may see it. */
export const recordContext = (base: Base, joined: Joined): ToolExtras => ({
  list: () => [],
  call: async () => ({ text: 'There is no such tool here.', refused: true }),
  async about(tx, { case: held, agent }) {
    if (!held.record) return {};
    const { access } = agent.definition;
    const entry = await base.get(tx, access, held.record).catch(() => undefined);
    if (!entry) return { record: 'gone, or not for you to see' };
    const model = (await base.models(tx, access)).find((m) => m.id === entry.model);
    return {
      record: {
        id: entry.id,
        model: { id: entry.model, name: model?.name },
        values: entry.values,
        files: await joined(tx, entry.id),
      },
    };
  },
});
