// A document, said without a word of what it is for: who sends it, what it holds, what it comes to.

export interface Paper {
  /** The language of the few words that are not given: the page numbers. */
  lang: 'fr' | 'en';
  /** Of the titles and the rules, as `#0c5f73`. */
  color: string;
  from: { name: string; logo?: Picture | undefined };
  title: string;
  /** Under the title: a number, a reference. */
  number?: string | undefined;
  to?: { label: string; name: string; lines: string[] } | undefined;
  /** Beside whom it is for: dates, most of the time. */
  beside: Fact[];
  subject?: string | undefined;
  parts: Part[];
  totals: (Fact & { strong?: boolean })[];
  /** After everything else: conditions, thanks. */
  end?: string | undefined;
  /** Said above an empty place to sign. */
  sign?: string | undefined;
  /** At the foot of each page. */
  foot?: string | undefined;
}
export interface Fact {
  label: string;
  value: string;
}
export type Part =
  | { kind: 'facts'; facts: Fact[] }
  /** Written as one writes at length: titles, lists, paragraphs. */
  | { kind: 'text'; label?: string; text: string }
  | { kind: 'table'; label?: string; head: { text: string; right?: boolean }[]; rows: string[][] };

/** A PNG or a JPEG, and its size. */
export interface Picture {
  bytes: Uint8Array;
  width: number;
  height: number;
}

/** What a page is made of, in points, the origin at the top left. A text stands on its `y`. */
export type Mark =
  | {
      is: 'text';
      x: number;
      y: number;
      size: number;
      bold: boolean;
      color: string;
      /** Where `x` is: its beginning, its middle or its end. */
      from: 'start' | 'middle' | 'end';
      text: string;
    }
  | { is: 'rule'; x: number; y: number; width: number; color: string }
  | { is: 'box'; x: number; y: number; width: number; height: number; color: string }
  | { is: 'logo'; x: number; y: number; width: number; height: number };
export type Page = Mark[];

/** A4. */
export const SHEET = { width: 595.28, height: 841.89 };
