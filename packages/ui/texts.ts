export type Locale = 'fr' | 'en';
/** The language of the page: whoever changes it draws the page again. */
export const locale = (): Locale => (document.documentElement.lang === 'en' ? 'en' : 'fr');

/** French puts a space before some marks: it never opens a line. */
const tied = (text: string) => text.replace(/ (?=[?!:;»%])/g, '\u00a0').replace(/« /g, '«\u00a0');

/**
 * Texts in both languages, read by their key. `{n}` is replaced; `{n|one|many}` chooses by the number.
 */
export function texts<K extends string>(all: Record<Locale, Record<K, string>>) {
  const fr = Object.fromEntries(
    Object.entries<string>(all.fr).map(([k, v]) => [k, tied(v)]),
  ) as Record<K, string>;
  const ready = { fr, en: all.en };
  return (key: K, params: Record<string, string | number> = {}): string => {
    const now = locale();
    const told = (text: string): string =>
      text.replace(CHOICE, (_, name: string, one?: string, many?: string) => {
        const value = params[name] ?? '';
        if (one === undefined) return String(value);
        const alone = now === 'fr' ? Number(value) < 2 : Number(value) === 1;
        return told(alone ? one : many!);
      });
    return told(ready[now][key]);
  };
}
/** Either side of a choice may hold a `{name}` of its own. */
const CHOICE = /\{(\w+)(?:\|((?:[^{}|]|\{\w+\})*)\|((?:[^{}]|\{\w+\})*))?\}/g;

const fr = {
  loading: 'Chargement…',
  try_again: 'Réessayer',
  hide: 'Masquer',
  show: 'Afficher',
  close: 'Fermer',
  cancel: 'Annuler',
  copy: 'Copier',
  copied: 'Copié',
  undo: 'Annuler',
  went_wrong: 'Quelque chose n’a pas marché. Réessayez.',
  today: 'Aujourd’hui',
  yesterday: 'Hier',
  remove: 'Retirer',
  see_all: 'Tout voir ({n})',
  file_open: 'Ouvrir {name}',
  file_download: 'Télécharger',
  file_new_tab: 'Ouvrir dans un onglet',
  file_unread: 'Ce fichier ne se montre pas ici. Téléchargez-le pour l’ouvrir.',
  file_in_tab: 'Ce document s’ouvre dans un onglet.',
  file_long: 'Le début du fichier. Téléchargez-le pour tout lire.',
  picture_next: 'Image suivante',
  picture_before: 'Image précédente',
  kind_image: 'Image',
  kind_pdf: 'PDF',
  kind_word: 'Word',
  kind_sheet: 'Excel',
  kind_slides: 'PowerPoint',
  kind_text: 'Texte',
  kind_table: 'Tableau',
  kind_audio: 'Son',
  kind_video: 'Vidéo',
  kind_file: 'Fichier',
};
export type UiKey = keyof typeof fr;
const en: Record<UiKey, string> = {
  loading: 'Loading…',
  try_again: 'Try again',
  hide: 'Hide',
  show: 'Show',
  close: 'Close',
  cancel: 'Cancel',
  copy: 'Copy',
  copied: 'Copied',
  undo: 'Undo',
  went_wrong: 'Something went wrong. Try again.',
  today: 'Today',
  yesterday: 'Yesterday',
  remove: 'Remove',
  see_all: 'See all ({n})',
  file_open: 'Open {name}',
  file_download: 'Download',
  file_new_tab: 'Open in a tab',
  file_unread: 'This file cannot be shown here. Download it to open it.',
  file_in_tab: 'This document opens in a tab.',
  file_long: 'The beginning of the file. Download it to read it all.',
  picture_next: 'Next picture',
  picture_before: 'Previous picture',
  kind_image: 'Picture',
  kind_pdf: 'PDF',
  kind_word: 'Word',
  kind_sheet: 'Excel',
  kind_slides: 'PowerPoint',
  kind_text: 'Text',
  kind_table: 'Table',
  kind_audio: 'Sound',
  kind_video: 'Video',
  kind_file: 'File',
};
export const t = texts({ fr, en });
