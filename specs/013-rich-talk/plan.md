# Plan : 013-rich-talk

- `packages/files` : tables `files` et `file_places` ; `store.ts` (contrat, disque) ; `kind.ts` (genre
  lu dans les premiers octets) ; `text.ts` (texte, PDF, Word, Excel).
- `packages/work` : `createTools` reçoit des outils de plus de l'application (`extras`). Un message peut
  être vide quand il porte des fichiers. Une réponse d'outil peut porter une image.
- `apps/server` : envoi en octets, lecture avec des en-têtes fermés, outils `list_files`, `read_file`,
  `write_file`, étapes dites par la ligne en direct.
- `packages/ui` : composants de base sortis de `apps/web` ; `packages/chat` : la discussion.
- En ligne : un volume monté sur `/data`, réglage `FILES_DIR`.
