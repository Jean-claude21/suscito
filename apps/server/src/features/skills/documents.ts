import type { Scoped } from '@kete/core';
import { type Files, isProgram } from '@kete/files';

/** The name of a file holds no `/`: the folders of a skill are kept in it so. */
const FOLDER = ' › ';
export const flatName = (path: string) => path.split('/').join(FOLDER);
export const pathOf = (name: string) => name.split(FOLDER).join('/');

/** What goes with a skill, named as its method names it. */
export const skillDocuments = (files: Files) => async (tx: Scoped, skill: string) =>
  (await files.on(tx, [{ kind: 'skill', id: skill }])).map(({ id, name }) => ({
    id,
    name: pathOf(name),
    program: isProgram(name),
  }));
