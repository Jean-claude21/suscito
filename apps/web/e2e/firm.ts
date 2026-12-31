/* eslint-disable @typescript-eslint/no-explicit-any -- answers are read as they come */
import type { Page } from 'playwright-core';
import { expect } from 'vitest';
import { until } from '../../server/test/world.ts';
import { day } from './content.ts';
import { DESK, type Person, PHONE, type Stage } from './stage.ts';

/** A company with several applications, records in them, and something that waits for its owner. */
export async function firm(s: Stage, owner: Person, ready: string[], name = 'Maison Colibri') {
  const c = await s.company(owner, name);
  await s.world.machine(owner);
  // Before there is anything else: the agent of the trials writes in the first table it finds.
  await owner.post(`${c.api}/messages`, {
    from: 'Awa Mensah <awa@example.com>',
    subject: 'Deux jours de plus ?',
    text: 'Bonjour, pouvons-nous garder la salle deux jours de plus ?',
  });
  await until(async () => (await owner.get(`${c.api}/requests`)).body.length);
  const apps: Record<string, string> = {};
  for (const key of ready) {
    const { body: file } = await owner.get(`${c.api}/apps/ready/${key}`);
    const { status, body } = await owner.post(`${c.api}/apps`, { file, open: true });
    expect(status, JSON.stringify(body)).toBe(201);
    apps[key] = body.id;
  }
  const models = (await owner.get(`${c.api}/models`)).body as { id: string; name: string }[];
  const model = (called: string) => models.find((m) => m.name === called)!.id;
  const write = async (called: string, all: object[]) => {
    const { status, body } = await owner.post(`${c.api}/changes`, {
      ops: all.map((values) => ({ kind: 'record.create', model: model(called), values })),
    });
    expect(status, JSON.stringify(body)).toBe(200);
    return body.effects.map((e: any) => e.id) as string[];
  };
  return { ...c, apps, model, write };
}

/** Records of projects and tasks, under way this month. */
export async function tasks(f: Awaited<ReturnType<typeof firm>>, by: string) {
  const [shop, move] = await f.write('Liste des projets', [
    { title: 'Ouvrir la boutique', who: by, day: day(28), aim: 'Vendre sur place dès la rentrée' },
    { title: 'Changer de local', who: by, day: day(20, 1) },
  ]);
  const steps = ['À faire', 'En cours', 'Fait'];
  return f.write(
    'Tâches du projet',
    [
      'Choisir l’enseigne',
      'Signer le bail',
      'Commander les étagères',
      'Prévenir les voisins',
      'Peindre la façade',
      'Former l’équipe',
      'Écrire les étiquettes',
      'Régler la caisse',
    ].map((title, i) => ({
      title,
      step: steps[i % 3],
      who: by,
      start: day(1 + i * 2),
      day: day(6 + i * 3),
      project: i % 4 ? shop : move,
    })),
  );
}

/** Nothing sticks out, whatever the screen. */
export async function fits(p: Page) {
  const was = p.viewportSize()!;
  for (const width of [DESK.width, 1024, PHONE.width]) {
    await p.setViewportSize({ width, height: 850 });
    const over = await p.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll('dialog')].map(
        (e) => e.scrollWidth - e.clientWidth,
      ),
    );
    expect(Math.max(...over), `${p.url()} at ${width}`).toBeLessThanOrEqual(0);
  }
  await p.setViewportSize(was);
}
export const shot = async (p: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await p.waitForTimeout(350);
  await p.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
