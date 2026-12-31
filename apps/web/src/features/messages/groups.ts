/** What was read of one group, and when. */
export interface ReadList<T> {
  list: T[];
  at: number;
}

/** Each group is read on its own: what moves from one to another is shown only where it was read last. */
export function apart<G extends string, T extends { id: string }>(
  read: Record<G, ReadList<T>>,
): Record<G, T[]> {
  const groups = Object.keys(read) as G[];
  const place = new Map<string, G>();
  for (const g of groups)
    for (const { id } of read[g].list) {
      const had = place.get(id);
      if (!had || read[g].at > read[had].at) place.set(id, g);
    }
  return Object.fromEntries(
    groups.map((g) => [g, read[g].list.filter((x) => place.get(x.id) === g)]),
  ) as Record<G, T[]>;
}
