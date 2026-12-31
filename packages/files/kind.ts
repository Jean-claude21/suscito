import { strFromU8 } from 'fflate';

/** The first bytes that say what a file is. */
const MARKS: [string, number, number[]][] = [
  ['image/png', 0, [0x89, 0x50, 0x4e, 0x47]],
  ['image/jpeg', 0, [0xff, 0xd8, 0xff]],
  ['image/gif', 0, [0x47, 0x49, 0x46, 0x38]],
  ['image/webp', 8, [0x57, 0x45, 0x42, 0x50]],
  ['application/pdf', 0, [0x25, 0x50, 0x44, 0x46]],
  ['audio/mpeg', 0, [0x49, 0x44, 0x33]],
  ['audio/wav', 8, [0x57, 0x41, 0x56, 0x45]],
  ['audio/ogg', 0, [0x4f, 0x67, 0x67, 0x53]],
  ['video/webm', 0, [0x1a, 0x45, 0xdf, 0xa3]],
  ['video/mp4', 4, [0x66, 0x74, 0x79, 0x70]],
];
const OFFICE = 'application/vnd.openxmlformats-officedocument.';
export const WORD = `${OFFICE}wordprocessingml.document`;
export const SHEET = `${OFFICE}spreadsheetml.sheet`;
const ZIPPED: Record<string, string> = {
  docx: WORD,
  xlsx: SHEET,
  pptx: `${OFFICE}presentationml.presentation`,
};
const TEXTS: Record<string, string> = {
  md: 'text/markdown',
  markdown: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
};

const extension = (name: string) => /\.([a-z0-9]{1,8})$/i.exec(name)?.[1]?.toLowerCase() ?? '';

/** Whether these bytes are words: valid UTF-8, nothing a text does not hold. */
export function asText(bytes: Uint8Array): string | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return text.includes('\0') ? null : text;
  } catch {
    // Older files of Windows, whose accents are not UTF-8.
    const text = strFromU8(bytes, true);
    // eslint-disable-next-line no-control-regex
    return /[\0-\x08\x0e-\x1f\x7f-\x9f]/.test(text) ? null : text;
  }
}

/** What a file is, read in its bytes. The name only tells apart what the bytes leave open. */
export function typeOf(name: string, bytes: Uint8Array): string {
  const found = MARKS.find(([, from, mark]) => mark.every((b, i) => bytes[from + i] === b));
  if (found) return found[0];
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return ZIPPED[extension(name)] ?? 'application/zip';
  if (asText(bytes) === null) return 'application/octet-stream';
  // A page or a drawing that could run something is only words here.
  return TEXTS[extension(name)] ?? 'text/plain';
}

/** How people sort files. What fits nowhere else is a document. */
export const FILE_GROUPS = ['image', 'document', 'table', 'media'] as const;
export type FileGroup = (typeof FILE_GROUPS)[number];
/** The types of each group, as patterns the database reads. */
export const GROUP_TYPES: Record<Exclude<FileGroup, 'document'>, string[]> = {
  image: ['image/%'],
  table: ['text/csv', SHEET],
  media: ['audio/%', 'video/%'],
};

/** What a browser may show in place. Anything else is taken away, never opened. */
export const isShown = (type: string) =>
  /^(image\/(png|jpeg|gif|webp)|audio\/|video\/|application\/pdf$|text\/)/.test(type) ||
  type === 'application/json';
