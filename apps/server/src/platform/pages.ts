import { randomBytes } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';

/** The answer for a path of the screens; undefined for what belongs to the API. `range`: the part asked for. */
export type Pages = (path: string, range?: string) => Response | undefined;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.vtt': 'text/vtt; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};
const API = /^\/(v1|auth|oauth|\.well-known|machine|in|forms|mcp|health)(\/|$)/;
// Nothing from elsewhere: no script, no image, no call. What an agent writes cannot open a way out.
const policy = (nonce: string) =>
  [
    "default-src 'none'",
    "media-src 'self'",
    "script-src 'self'",
    // An editor puts its own styles on the page: those of this page, told by a number made for it.
    `style-src 'self' 'nonce-${nonce}'`,
    "font-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

/** The first and last byte of the one part asked for; null when it holds nothing, undefined for the whole. */
export function partOf(
  range: string | undefined,
  size: number,
): [number, number] | null | undefined {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(range ?? '') ?? [];
  if (!from && !to) return undefined;
  const first = from ? Number(from) : Math.max(0, size - Number(to));
  const last = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return first <= last ? [first, last] : null;
}

/** Reads the built screens once, in memory: a path is looked up, never opened on the disk. */
export async function loadPages(dir: string): Promise<Pages | null> {
  const files = new Map<string, { body: Buffer<ArrayBuffer>; type: string }>();
  const names = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  for (const f of names) {
    const type = TYPES[extname(f.name)];
    if (!f.isFile() || !type) continue;
    const full = join(f.parentPath, f.name);
    const path = `/${relative(dir, full).split(sep).join('/')}`;
    files.set(path, { body: Buffer.from(await readFile(full)), type });
  }
  const index = files.get('/index.html');
  if (!index) return null;
  const page = index.body.toString();
  return (path, range) => {
    if (API.test(path)) return undefined;
    const found = files.get(path);
    // A missing file is missing; any other address is a screen, and the screens know their addresses.
    if (!found && extname(path)) return undefined;
    const { body, type } = found ?? index;
    // Some devices play a film only when it is given part by part.
    if (type === 'video/mp4') {
      const part = partOf(range, body.length);
      const headers = {
        'content-type': type,
        'accept-ranges': 'bytes',
        'cache-control': 'no-cache',
      };
      if (part === null)
        return new Response(null, {
          status: 416,
          headers: { ...headers, 'content-range': `bytes */${body.length}` },
        });
      const [first, last] = part ?? [0, body.length - 1];
      return new Response(body.subarray(first, last + 1), {
        status: part ? 206 : 200,
        headers: {
          ...headers,
          'content-length': String(last - first + 1),
          ...(part && { 'content-range': `bytes ${first}-${last}/${body.length}` }),
        },
      });
    }
    const nonce = randomBytes(16).toString('base64');
    const own = body === index.body ? page.replace('__NONCE__', nonce) : body;
    return new Response(own, {
      headers: {
        'content-type': type,
        'content-security-policy': policy(nonce),
        // Given by a link, to whom the company chose: not to be found by searching.
        ...(path.startsWith('/form/') && { 'x-robots-tag': 'noindex, nofollow' }),
        'cache-control': path.startsWith('/assets/')
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
      },
    });
  };
}
