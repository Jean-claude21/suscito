import { randomUUID } from 'node:crypto';
import { todayThere } from '../../server/test/world.ts';
import type { Person, Stage } from './stage.ts';

/** A day of this month, or of the ones around it. */
export const day = (n: number, months = 0) => {
  const [year, month] = todayThere().split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1 + months, n)).toISOString().slice(0, 10);
};
export const STEPS = ['Idée', 'Rédaction', 'Relecture', 'Publié'];
const CANALS = ['Blog', 'LinkedIn', 'Infolettre', 'Vidéo'];
const NAMES = [
  'Pourquoi nous avons changé d’avis',
  'Le guide des premiers jours',
  'Trois clients racontent',
  'Ce que l’année nous a appris',
  'Une visite de l’atelier',
  'Les questions qu’on nous pose',
  'Avant et après',
  'Le mot du mois',
];

/** What a content team keeps: two linked models, a view of each shape, and a board that gathers them. */
export async function content(s: Stage, owner: Person, api: string, me: string, agent: string) {
  // Away from the application, whose policy refuses styles written in a page.
  const shot = await s.blank();
  const photo = async (name: string, hue: number) => {
    await shot.setViewportSize({ width: 480, height: 300 });
    await shot.setContent(
      `<body style="margin:0;height:100vh;background:radial-gradient(circle at 70% 30%,hsl(${hue} 70% 75%),hsl(${hue + 40} 45% 35%))">`,
    );
    return (await owner.send(api, name, new Uint8Array(await shot.screenshot()))).body.id as string;
  };
  const photos = [
    await photo('aube.png', 20),
    await photo('mer.png', 170),
    await photo('soir.png', 250),
  ];
  await shot.context().close();

  const [posts, plans] = [randomUUID(), randomUUID()];
  const write = async (ops: object[]) => {
    const { status, body } = await owner.post(`${api}/changes`, { ops });
    if (status !== 200) throw new Error(JSON.stringify(body));
    return body;
  };
  await write([
    {
      kind: 'model.create',
      id: plans,
      name: 'Campagnes',
      fields: [{ kind: 'text', key: 'title', label: 'Nom' }],
    },
    {
      kind: 'model.create',
      id: posts,
      name: 'Contenus',
      description: 'Tout ce que nous publions.',
      fields: [
        { kind: 'text', key: 'title', label: 'Titre' },
        { kind: 'choice', key: 'etape', label: 'Étape', options: STEPS },
        { kind: 'choice', key: 'canal', label: 'Canal', options: CANALS },
        { kind: 'date', key: 'jour', label: 'Publication' },
        { kind: 'date', key: 'fin', label: 'Fin' },
        { kind: 'who', key: 'qui', label: 'Fait par' },
        { kind: 'money', key: 'budget', label: 'Budget' },
        { kind: 'link', key: 'campagne', label: 'Campagne', model: plans },
        { kind: 'file', key: 'visuel', label: 'Visuel', pictures: true },
        { kind: 'text', key: 'notes', label: 'Notes', long: true },
      ],
    },
  ]);
  const camps = [randomUUID(), randomUUID()];
  await write([
    { kind: 'record.create', model: plans, id: camps[0], values: { title: 'Rentrée' } },
    { kind: 'record.create', model: plans, id: camps[1], values: { title: 'Lancement' } },
    ...Array.from({ length: 24 }, (_, i) => ({
      kind: 'record.create',
      model: posts,
      values: {
        title: i < 8 ? NAMES[i] : `${NAMES[i % 8]}, ${i < 16 ? 'suite' : 'version courte'}`,
        ...(i === 23 ? {} : { etape: STEPS[(i * 3) % 4] }),
        canal: CANALS[[0, 1, 1, 2, 3, 1, 0, 2][i % 8]!],
        ...(i % 11 === 10
          ? {}
          : {
              jour: day(1 + ((i * 5) % 27), (i % 4) - 2),
              fin: day(6 + ((i * 5) % 27), (i % 4) - 2),
            }),
        ...(i % 5 === 4 ? {} : { qui: i % 2 ? me : agent }),
        budget: `${120 + ((i * 37) % 300)}.50`,
        campagne: camps[i % 2],
        ...(i % 4 === 3 ? {} : { visuel: photos[i % 3] }),
      },
    })),
  ]);
  const shapes = {
    'Par étape': { shape: 'columns', by: 'etape', fields: ['canal', 'jour', 'qui'] },
    Calendrier: { shape: 'calendar', start: 'jour' },
    Frise: { shape: 'timeline', start: 'jour', end: 'fin' },
    Visuels: { shape: 'gallery', cover: 'visuel', fields: ['etape', 'qui'] },
    'Budget par mois': {
      shape: 'chart',
      measure: { of: 'sum', field: 'budget' },
      parts: [{ by: 'jour', step: 'month' }, { by: 'canal' }],
    },
    'Par canal': { shape: 'chart', parts: [{ by: 'canal' }] },
    'Budget engagé': { shape: 'number', measure: { of: 'sum', field: 'budget' } },
    'À relire': {
      shape: 'table',
      where: [{ field: 'etape', is: 'any', value: ['Relecture'] }],
      fields: ['jour', 'qui', 'canal'],
    },
  };
  const views: Record<string, string> = {};
  for (const [name, view] of Object.entries(shapes)) {
    const { status, body } = await owner.post(`${api}/views`, {
      view: { name, model: posts, ...view },
    });
    if (status !== 200) throw new Error(JSON.stringify(body));
    views[name] = body.id;
  }
  const board = (
    await owner.post(`${api}/boards`, {
      board: {
        name: 'La semaine',
        tiles: [
          { view: views['Budget engagé'], width: 1 },
          { view: views['Par canal'], width: 1 },
          { view: views['Budget par mois'], width: 2 },
          { view: views['Par étape'], width: 4 },
          { view: views['À relire'], width: 2 },
          { view: views.Visuels, width: 2 },
        ],
      },
    })
  ).body.id as string;
  return { posts, plans, views, board, photos };
}
