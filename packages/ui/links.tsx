import type { ReactNode } from 'react';

const ADDRESS = /https?:\/\/[^\s<>"'`\])]*[^\s<>"'`\]).,;:!?*_]/gi;

/** The addresses of the web in a text, each once. */
export const linksIn = (text: string): string[] => [...new Set(text.match(ADDRESS) ?? [])];

const literal = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The names called with `@` stand out. */
export function named(text: string, names: string[]): ReactNode {
  if (!names.length || !text.includes('@')) return text;
  const longest = [...names].sort((a, b) => b.length - a.length).map(literal);
  const call = new RegExp(
    `(?<![\\p{L}\\p{N}])(@(?:${longest.join('|')}))(?![\\p{L}\\p{N}])`,
    'giu',
  );
  return text.split(call).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));
}
