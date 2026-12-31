/** The address alone, out of « Name <address> »: a name may hold another one. */
export const addressOf = (from: string): string => {
  const inside = /<([^<>]*)>\s*$/.exec(from)?.[1] ?? from;
  return /^[^\s<>@]+@[^\s<>@]+$/.test(inside.trim()) ? inside.trim().toLowerCase() : '';
};
/** Whether it is this address, or one of this domain. */
export const isAmong = (address: string, list: string[]) =>
  list.some((one) => address === one || address.endsWith(`@${one.replace(/^@/, '')}`));
