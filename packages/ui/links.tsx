import type { ReactNode } from 'react';

const ADDRESS = /https?:\/\/[^\s<>"'`\])]*[^\s<>"'`\]).,;:!?*_]/gi;

/** The addresses of the web in a text, each once. */
export const linksIn = (text: string): string[] => [...new Set(text.match(ADDRESS) ?? [])];

/** Words as they were written, whose addresses can be followed. */
export function Linked({ text }: { text: string }): ReactNode {
  const words = text.split(ADDRESS);
  const found = text.match(ADDRESS) ?? [];
  return words.map((said, i) => (
    <span key={i}>
      {said}
      {found[i] && (
        <a className="lnk" href={found[i]} target="_blank" rel="noopener noreferrer">
          {found[i]}
        </a>
      )}
    </span>
  ));
}
