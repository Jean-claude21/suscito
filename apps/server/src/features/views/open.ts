import type { Access } from '@kete/base';
import type { Scoped } from '@kete/core';
import type { KeptBoard, Views } from '@kete/views';

/** The boards that show them something. One made only of what is closed to them is not named. */
export async function openBoards(tx: Scoped, views: Views, access: Access): Promise<KeptBoard[]> {
  const boards = await views.boards(tx);
  if (!boards.length || access.level === 'manage') return boards;
  const seen = new Set((await views.list(tx, access)).map((v) => v.id));
  return boards.filter((b) => !b.tiles.length || b.tiles.some((t) => seen.has(t.view)));
}
