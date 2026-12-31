import { KeteError, type Scoped } from '@kete/core';
import { type Entry, isProgram, unpack } from '@kete/files';
import { read, type SkillHolder, SkillInput } from '@kete/work';
import { z } from 'zod';
import {
  access,
  type App,
  type Asked,
  id,
  inCompany,
  json,
  may,
  mayAct,
  me,
  type Services,
} from '../../platform/http.ts';
import { readChange } from './changes.ts';
import { flatName, skillDocuments } from './documents.ts';
import { folded, MOST } from './fold.ts';
import type { FetchSkill } from './link.ts';
import { mayGive, mayShapeSkill } from './right.ts';

const Holder = z.union([
  z.literal('everyone'),
  z.templateLiteral([z.enum(['agent', 'team']), ':', z.uuid()]),
]);
const holderOf = (raw: z.infer<typeof Holder>): SkillHolder => {
  if (raw === 'everyone') return { kind: 'everyone' };
  const [kind, id] = raw.split(':');
  return { kind: kind as 'agent' | 'team', id: id! };
};
const Where = z.string().max(500).optional();

/** What agents know how to do: written, brought from elsewhere, given. */
export function skillRoutes(
  co: App,
  { db, engine, hub, fetchSkill }: Services & { fetchSkill: FetchSkill },
) {
  const { files, work } = engine;
  const here = inCompany(db);
  const changed = (c: Asked) => {
    for (const what of ['work', 'skills', 'files']) hub.tell(`company:${c.get('company')}`, what);
  };
  const mayHold = (c: Asked, tx: Scoped, to: SkillHolder) =>
    mayGive(c, tx, work, to.kind === 'team' ? to.id : NOBODY);

  co.get('/skills', async (c) => c.json(await here(c, (tx) => work.skills(tx))));
  co.get('/skills/:id', async (c) =>
    c.json(
      await here(c, async (tx) => ({
        ...(await work.skill(tx, id(c))),
        documents: await skillDocuments(files)(tx, id(c)),
        went: (await work.reliability(tx, id(c))).get(id(c)) ?? null,
        /** What an agent proposes to change of it. */
        waits:
          (await work.requests(tx, { state: 'open' })).find(
            (r) => r.kind === 'skill' && r.body.skill === id(c),
          )?.id ?? null,
      })),
    ),
  );
  co.get('/skills/:id/versions', async (c) =>
    c.json(
      await here(c, async (tx) => {
        await work.skill(tx, id(c));
        return work.skillVersions(tx, id(c));
      }),
    ),
  );
  co.post('/skills/:id/restore', may('work'), async (c) => {
    const back = read(
      z.object({ version: z.number().int(), expect: z.number().int() }),
      await json(c),
    );
    const saved = await here(c, async (tx) => {
      await mayShapeSkill(c, tx, work, id(c));
      return work.restoreSkill(tx, id(c), back.version, { by: me(c), expect: back.expect });
    });
    changed(c);
    return c.json(saved);
  });
  co.get('/skill-changes/:id', async (c) =>
    c.json(await here(c, (tx) => readChange(tx, access(c), work, id(c)))),
  );
  /** Each trial is a work of an agent: only who may decide of it launches them. */
  co.post('/skill-changes/:id/try', may('work'), async (c) => {
    const cases = await here(c, async (tx) => {
      const { skill } = await work.skillChange(tx, id(c));
      if (!skill) throw new KeteError('nothing_to_try', 409);
      await mayShapeSkill(c, tx, work, skill);
      await mayAct(c, tx);
      return work.tryChange(tx, id(c), me(c));
    });
    return c.json({ cases }, 201);
  });

  /** Reads one to be looked at: nothing is given yet, and its documents are forgotten in a day. */
  async function opened(c: Asked, entries: Entry[], where: string | undefined, called: string) {
    const found = folded(entries, { where, called });
    if ('several' in found) return c.json(found);
    const documents = await here(c, async (tx) => {
      const kept = [];
      for (const { path, bytes } of found.documents) {
        const { id, size } = await files.add(tx, { name: flatName(path), bytes, actor: me(c) });
        kept.push({ id, name: path, size, program: isProgram(path) });
      }
      return kept;
    });
    return c.json({ ...found, documents });
  }
  const maySome = (c: Asked) => here(c, (tx) => mayGive(c, tx, work));
  co.post('/skills/read', may('work'), async (c) => {
    await maySome(c);
    const { name, where } = read(
      z.object({ name: z.string().min(1).max(200), where: Where }),
      c.req.query(),
    );
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b;
    const entries = zipped ? unpack(bytes, MOST) : [{ path: name.replace(/[/\\]/g, ' '), bytes }];
    return opened(c, entries, where, name.replace(/\.[a-z0-9]+$/i, ''));
  });
  co.post('/skills/link', may('work'), async (c) => {
    await maySome(c);
    const { link, where } = read(
      z.object({ link: z.string().trim().min(1).max(500), where: Where }),
      await json(c),
    );
    return opened(c, await fetchSkill(link, where), where, lastOf(link));
  });

  co.post('/skills', may('work'), async (c) => {
    const { documents, to, expect, ...input } = read(
      SkillInput.extend({
        /** Read with it, and kept with it. */
        documents: z.array(z.uuid()).max(MOST.files).default([]),
        to: Holder.optional(),
        /** The version they had before their eyes. */
        expect: z.number().int().optional(),
      }),
      await json(c),
    );
    const saved = await here(c, async (tx) => {
      const holder = to && holderOf(to);
      if (input.id) await mayShapeSkill(c, tx, work, input.id);
      else if (holder) await mayHold(c, tx, holder);
      else throw new KeteError('bad_request');
      const skill = await work.saveSkill(tx, input, { by: me(c), expect });
      await files.attach(tx, documents, [{ kind: 'skill', id: skill.id }]);
      if (holder && !input.id) await work.giveSkill(tx, skill.id, holder, true);
      return skill;
    });
    changed(c);
    return c.json(saved);
  });
  const give = (given: boolean) => async (c: Asked) => {
    const to = holderOf(read(Holder, c.req.param('holder')));
    await here(c, async (tx) => {
      await mayHold(c, tx, to);
      await work.giveSkill(tx, id(c), to, given);
    });
    changed(c);
    return c.body(null, 204);
  };
  co.put('/skills/:id/on/:holder', may('work'), give(true));
  co.delete('/skills/:id/on/:holder', may('work'), give(false));
  co.delete('/skills/:id', may('work'), async (c) => {
    await here(c, async (tx) => {
      await mayShapeSkill(c, tx, work, id(c));
      await work.removeSkill(tx, id(c));
      await files.clear(tx, { kind: 'skill', id: id(c) });
    });
    changed(c);
    return c.body(null, 204);
  });
}
/** What the end of an address calls it. */
function lastOf(link: string): string {
  const end =
    link
      .replace(/[?#].*$/, '')
      .split('/')
      .filter(Boolean)
      .pop() ?? '';
  try {
    return decodeURIComponent(end);
  } catch {
    return end;
  }
}
/** No team bears it: only who manages gives to an agent, or to everyone. */
const NOBODY = 'nobody';
