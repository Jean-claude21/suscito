import type { ReactNode } from 'react';

const ADDRESS = /https?:\/\/[^\s<>"'`\])]*[^\s<>"'`\]).,;:!?*_]/gi;

/** The addresses of the web in a text, each once. */
export const linksIn = (text: string): string[] => [...new Set(text.match(ADDRESS) ?? [])];

const literal = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function named(text: string, names: string[]): ReactNode {
  if (!names.length || !text.includes('@')) return text;
  const longest = [...names].sort((a, b) => b.length - a.length).map(literal);
  const call = new RegExp(
    `(?<![\\p{L}\\p{N}])(@(?:${longest.join('|')}))(?![\\p{L}\\p{N}])`,
    'giu',
  );
  return text.split(call).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));
}

/** Words as they were written: addresses can be followed, and the `names` called with `@` stand out. */
export function Linked({ text, names = [] }: { text: string; names?: string[] }): ReactNode {
  const words = text.split(ADDRESS);
  const found = text.match(ADDRESS) ?? [];
  return words.map((said, i) => (
    <span key={i}>
      {named(said, names)}
      {found[i] && (
        <a className="lnk" href={found[i]} target="_blank" rel="noopener noreferrer">
          {found[i]}
        </a>
      )}
    </span>
  ));
}
