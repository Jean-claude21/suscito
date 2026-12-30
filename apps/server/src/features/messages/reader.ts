// Who reads what comes to an address: a step like any other, woken by a message received there.
import type { Scoped } from '@kete/core';
import type { Attribution, Work } from '@kete/work';
import type { Settings } from './settings.ts';
import { readerWords } from './words.ts';

export const readerOf = (work: Work) => ({
  /** What someone changed in it since stays: only who holds it and what it may send are set here. */
  async set(
    tx: Scoped,
    box: { id: string; address: string; attribution: string | null; settings: Settings },
    agent: string,
    locale: string,
  ): Promise<string> {
    const known = (await work.attributions(tx)).find((a) => a.id === box.attribution);
    // An agent that is never to send stays so, whatever is chosen here.
    const own = (await work.agent(tx, agent)).definition.rights['send_message'];
    const { send_message: _, ...others } = known?.definition.rights ?? {};
    const alone = box.settings.rules.known === 'alone' && own !== 'never';
    const rights = { ...others, ...(alone ? { send_message: 'alone' as const } : {}) };
    const w = readerWords(locale);
    const definition = known
      ? { ...known.definition, holder: { kind: 'agent' as const, id: agent }, rights }
      : {
          name: `${w.name} ${box.address}`.slice(0, 80),
          purpose: w.purpose,
          holder: { kind: 'agent' as const, id: agent },
          wake: {
            facts: ['message'],
            when: [{ fact: 'message', field: 'box', is: 'equal', value: box.address }],
          },
          result: {
            fact: `mail_${box.id.slice(0, 8)}`,
            title: w.title,
            fields: [{ kind: 'text', key: 'done', label: w.done, long: true, required: true }],
          },
          rights,
        };
    const saved = await work.saveAttribution(tx, {
      ...(known ? { id: known.id } : {}),
      definition: definition as Attribution,
    });
    return saved.id;
  },
  async remove(tx: Scoped, id: string) {
    if ((await work.attributions(tx)).some((a) => a.id === id))
      await work.removeAttribution(tx, id);
  },
});
