import { KeteError } from '@kete/core';
import { unzipSync } from 'fflate';

/** One file of a folder. */
export interface Entry {
  /** From the top of the folder, with `/`. */
  path: string;
  bytes: Uint8Array;
}

/** Hidden, or put there by a computer and not by a person. */
export const isAside = (path: string) =>
  path
    .split('/')
    .some((part) => part.startsWith('.') || part === '__MACOSX' || part === 'node_modules');

/** What a `.zip` holds, never more than `most`, whatever it says of itself. */
export function unpack(bytes: Uint8Array, most: { files: number; bytes: number }): Entry[] {
  let count = 0;
  let size = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter(f) {
        if (f.name.endsWith('/') || isAside(f.name)) return false;
        count++;
        size += f.originalSize;
        if (count > most.files || size > most.bytes) throw new KeteError('folder_too_large', 413);
        return true;
      },
    });
  } catch (error) {
    if (error instanceof KeteError) throw error;
    throw new KeteError('folder_unreadable', 422);
  }
  return Object.entries(files).map(([path, bytes]) => ({ path: path.replace(/\\/g, '/'), bytes }));
}

const PROGRAM =
  /\.(py|js|mjs|cjs|ts|tsx|jsx|sh|bash|zsh|fish|rb|pl|php|bat|cmd|ps1|psm1|vbs|lua|go|rs|java|jar|exe|msi|dll|so|dylib|wasm|app|com|scr)$/i;
/** Whether it is made to be run. Nothing here runs it. */
export const isProgram = (name: string) => PROGRAM.test(name);
