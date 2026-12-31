// A folder chosen or dropped here, made into one file to send.
import { ApiError } from '../../shared/api.ts';

export interface Picked {
  path: string;
  file: File;
}
const MOST = { files: 60, bytes: 5 * 2 ** 20 };
const isAside = (path: string) =>
  path
    .split('/')
    .some((part) => part.startsWith('.') || part === 'node_modules' || part === '__MACOSX');

export const fromInput = (list: FileList): Picked[] =>
  [...list].map((file) => ({ path: file.webkitRelativePath || file.name, file }));

/** What was dropped, folders opened. To be called at once: the browser forgets it afterwards. */
export async function fromDrop(items: DataTransferItemList): Promise<Picked[]> {
  const tops = [...items].flatMap((i) => i.webkitGetAsEntry() ?? []);
  const found: Picked[] = [];
  const open = async (entry: FileSystemEntry, path: string): Promise<void> => {
    if (isAside(path) || found.length > MOST.files) return;
    if (entry.isFile) {
      const file = await new Promise<File>((ok, no) => (entry as FileSystemFileEntry).file(ok, no));
      found.push({ path, file });
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // Given a hundred at a time, until none is left.
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no));
      if (!some.length) return;
      for (const e of some) await open(e, `${path}/${e.name}`);
    }
  };
  for (const top of tops) await open(top, top.name);
  return found;
}

/** One file goes as it is; several become an archive. */
export async function asOne(picked: Picked[]): Promise<{ name: string; bytes: Blob }> {
  const [only] = picked;
  if (!only) throw new ApiError('skill_not_there', 422);
  if (picked.length === 1 && !only.path.includes('/'))
    return { name: only.file.name, bytes: only.file };
  const kept = picked.filter((p) => !isAside(p.path));
  if (kept.length > MOST.files || kept.reduce((n, p) => n + p.file.size, 0) > MOST.bytes)
    throw new ApiError('folder_too_large', 413);
  const { zipSync } = await import('fflate');
  const files: Record<string, Uint8Array> = {};
  for (const { path, file } of kept) files[path] = new Uint8Array(await file.arrayBuffer());
  return { name: only.path.split('/')[0]!, bytes: new Blob([zipSync(files) as BlobPart]) };
}
