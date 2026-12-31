// Fetches a skill where a link leads: a repository, one of its folders, a text, or a `.zip`.
import { KeteError } from '@kete/core';
import { type Entry, unpack } from '@kete/files';
import type { Reach } from '@kete/tools';
import { MOST, skillsIn } from './fold.ts';

const TURNS = 3;
/** Where a forge keeps the list of its files, and each of them. */
interface Forge {
  tree(repo: string, ref: string): string;
  raw(repo: string, ref: string, path: string): string;
}
const FORGES: Record<string, Forge> = {
  'github.com': {
    tree: (repo, ref) => `https://api.github.com/repos/${repo}/git/trees/${ref}?recursive=1`,
    raw: (repo, ref, path) => `https://raw.githubusercontent.com/${repo}/${ref}/${path}`,
  },
};

/** `where`: a folder of it already chosen. */
export function createLinks(reach: Reach, forges = FORGES) {
  async function get(address: string): Promise<{ bytes: Uint8Array; type: string }> {
    let url = new URL(address);
    for (let turn = 0; turn <= TURNS; turn++) {
      const answer = await reach(url, { headers: { 'user-agent': 'skill-reader' } }).catch(
        (error: unknown) => {
          if (error instanceof KeteError) throw error;
          throw new KeteError('link_closed', 422);
        },
      );
      const to = answer.status >= 300 && answer.status < 400 && answer.headers.get('location');
      if (to) {
        url = new URL(to, url);
        continue;
      }
      if (!answer.ok) throw new KeteError('link_closed', 422, { status: answer.status });
      return {
        bytes: new Uint8Array(await answer.arrayBuffer()),
        type: answer.headers.get('content-type') ?? '',
      };
    }
    throw new KeteError('link_closed', 422);
  }

  async function ofForge(forge: Forge, url: URL, where?: string): Promise<Entry[]> {
    const [owner, name, kind, ref = 'HEAD', ...rest] = url.pathname
      .split('/')
      .filter(Boolean)
      .map(decodeURIComponent);
    if (!owner || !name) throw new KeteError('skill_not_there', 422);
    const repo = `${owner}/${name.replace(/\.git$/, '')}`;
    const given = kind === 'tree' || kind === 'blob' ? rest.join('/') : '';
    // A link to its SKILL.md is a link to its folder.
    const inside =
      kind === 'blob' && /(^|\/)skill\.md$/i.test(given) ? given.replace(/[^/]*$/, '') : given;
    const listed = JSON.parse(
      new TextDecoder().decode((await get(forge.tree(repo, encodeURIComponent(ref)))).bytes),
    ) as { tree?: { path: string; type: string; size?: number }[] };
    const files = (listed.tree ?? []).filter(
      (f) =>
        f.type === 'blob' &&
        (!inside || f.path === inside || f.path.startsWith(`${inside.replace(/\/$/, '')}/`)),
    );
    const fetched = async (list: typeof files): Promise<Entry[]> => {
      if (list.length > MOST.files || list.reduce((n, f) => n + (f.size ?? 0), 0) > MOST.bytes)
        throw new KeteError('folder_too_large', 413);
      const all: Entry[] = [];
      // A few at once: a forge closes its door to whoever asks for everything together.
      for (let i = 0; i < list.length; i += 6)
        all.push(
          ...(await Promise.all(
            list.slice(i, i + 6).map(async ({ path }) => ({
              path,
              bytes: (
                await get(
                  forge.raw(
                    repo,
                    encodeURIComponent(ref),
                    path.split('/').map(encodeURIComponent).join('/'),
                  ),
                )
              ).bytes,
            })),
          )),
        );
      return all;
    };
    const roots = skillsIn(files.map((f) => f.path));
    const root = where ?? (roots.length === 1 ? roots[0] : undefined);
    if (root !== undefined) return fetched(files.filter((f) => f.path.startsWith(root)));
    // Several: only what says which is which. None: the texts, if there is one alone.
    return fetched(
      files.filter((f) =>
        (roots.length ? /(^|\/)skill\.md$/i : /\.(md|markdown|txt)$/i).test(f.path),
      ),
    );
  }

  return async function fetchSkill(link: string, where?: string): Promise<Entry[]> {
    let url: URL;
    try {
      url = new URL(link.trim());
    } catch {
      throw new KeteError('link_unreadable', 422);
    }
    const forge = forges[url.hostname.replace(/^www\./, '')];
    if (forge) return ofForge(forge, url, where);
    const { bytes, type } = await get(url.href);
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) return unpack(bytes, MOST);
    // A page to look at is not a method: it would be read with all that surrounds it.
    if (/html/.test(type)) throw new KeteError('skill_not_there', 422);
    const name = decodeURIComponent(url.pathname.split('/').pop() || 'skill');
    return [{ path: /\.(md|markdown|txt)$/i.test(name) ? name : `${name}.md`, bytes }];
  };
}
export type FetchSkill = ReturnType<typeof createLinks>;
