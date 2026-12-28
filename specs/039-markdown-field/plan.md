# Plan · 039-markdown-field

## Module `@kete/writing`

Il connaît `ui` seulement ; `chat` et `intelligent-ui` l'utilisent. Le texte gardé est toujours la source : on dessine
par-dessus, on ne la récrit jamais. Moteur : CodeMirror 6 (licence MIT), et sa lecture du Markdown sans les langages
de programmation qu'elle apporte d'habitude.

| Fichier       | Ce qu'il tient                                                                 |
| ------------- | ------------------------------------------------------------------------------ |
| `writing.tsx` | Le champ : boîte simple d'abord, éditeur dès qu'il est là, limite, obligatoire |
| `editor.tsx`  | L'éditeur, la barre, « / », coller, chargé à part                              |
| `gestures.ts` | Ce que fait chaque geste au texte, sans écran : essayé seul                    |
| `drawn.ts`    | Signes cachés, puces, cases, tableaux dessinés                                 |
| `pasted.ts`   | Une page collée devient du Markdown                                            |

## Sécurité des pages

L'éditeur pose ses styles lui-même. Chaque page rendue porte un nombre au hasard, dit dans sa politique et dans la page ;
seuls ces styles-là passent. Rien d'autre ne s'ouvre.

## Écrans

- `@kete/chat` : la zone d'écriture passe à l'éditeur ; bouton « Aa ». `emphasis.ts` disparaît.
- `features/base` : `Input` prend l'éditeur pour un texte long, sauf `plain` ; `values.tsx` le dessine.
- `features/{agents,attributions,teams,projects,briefings}` : le champ et la lecture.
