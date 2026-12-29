import type { Access, Asker, Base, Field } from '@kete/base';
import { KeteError, type Scoped } from '@kete/core';
import type { Pointed } from '@kete/work';

/**
 * What a person shows, once it is sure that they see it: a record, a field, or a question they could ask
 * themselves. In its conditions, « me » is them: whoever reads it later is someone else.
 */
export async function checkPointed(
  tx: Scoped,
  base: Base,
  access: Access,
  asker: Asker,
  { label, holds }: Pointed,
): Promise<Pointed> {
  if (!holds.length) return { label, holds };
  const models = await base.models(tx, access);
  const checked: Pointed['holds'] = [];
  for (const h of holds) {
    const model = models.find((m) => m.id === h.model);
    if (!model) throw new KeteError('model_unknown', 404);
    const field = (key: string) => model.fields.find((f) => f.key === key && !f.archived);
    if (h.record) {
      const { model: its } = await base.get(tx, access, h.record);
      if (its !== h.model) throw new KeteError('not_found', 404);
      if (h.field && !field(h.field)) throw new KeteError('unknown_field', 400, { key: h.field });
    } else {
      const { model: of, where, measure, parts } = h;
      await base.summary(tx, access, {
        model: of,
        where,
        parts,
        asker,
        ...(measure && { measure }),
      });
    }
    const them = (f: Field | undefined, v: string) =>
      f?.kind === 'who' && v === 'me' ? asker.me! : v;
    checked.push({
      ...h,
      where: h.where.map((c) => {
        const f = field(c.field) as Field | undefined;
        if (typeof c.value === 'string') return { ...c, value: them(f, c.value) };
        return Array.isArray(c.value) ? { ...c, value: c.value.map((v) => them(f, v)) } : c;
      }),
    });
  }
  return { label, holds: checked };
}
