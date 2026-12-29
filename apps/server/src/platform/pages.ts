import { randomBytes } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';

/** The answer for a path of the screens; undefined for what belongs to the API. */
export type Pages = (path: string) => Response | undefined;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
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
  return (path) => {
    if (API.test(path)) return undefined;
    const found = files.get(path);
    // A missing file is missing; any other address is a screen, and the screens know their addresses.
    if (!found && extname(path)) return undefined;
    const { body, type } = found ?? index;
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
