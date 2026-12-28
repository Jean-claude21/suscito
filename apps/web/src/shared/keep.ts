type Kept = 'lang' | 'theme' | 'notices' | 'company' | 'bar';

/** A preference of this device, one year. Named on the cookies page. */
export function keep(name: Kept, value: string) {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `suscito_${name}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}
export const keptHere = (name: Kept) =>
  document.cookie.match(`(?:^|; )suscito_${name}=([a-z0-9-]+)`)?.[1];

const PREFIX = 'draft:';
/** What someone was writing, until this tab closes or they sign out. */
export const drafts = {
  read: (key: string) => sessionStorage.getItem(PREFIX + key) ?? '',
  write: (key: string, text: string) =>
    text ? sessionStorage.setItem(PREFIX + key, text) : sessionStorage.removeItem(PREFIX + key),
  forget: () => sessionStorage.clear(),
};
