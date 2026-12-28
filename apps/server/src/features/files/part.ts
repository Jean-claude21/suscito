/** The part of a file a player asks for, to go on from the middle; null when it asks for none we can give. */
export function partOf(
  asked: string | undefined,
  size: number,
): { from: number; to: number } | null {
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(asked ?? '') ?? [];
  if (first === undefined || last === undefined || !(first || last)) return null;
  const from = first ? Number(first) : Math.max(0, size - Number(last));
  const to = first && last ? Math.min(Number(last), size - 1) : size - 1;
  return from <= to ? { from, to } : null;
}
