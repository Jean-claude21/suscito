# Plan · 045-in-and-out

- `packages/base/sheet.ts` (s'ouvre aussi dans un navigateur) : lire un texte séparé (`;`, `,`, tabulation, guillemets) et des
  octets (UTF-8, sinon Windows-1252).
- `apps/web/.../in-out/workbook.ts` : la première feuille d'un .xlsx, avec ce que le navigateur sait faire (décompression, XML).
  Aucune dépendance.
- `packages/base/cells.ts` : d'une case écrite à une valeur, selon la sorte du champ ; et l'inverse pour l'export. Le sens des
  dates se devine sur toute la colonne.
- `packages/base/importing.ts` : compare les lignes aux fiches (par un champ), rend `{news, changes, same, wrong,
missing}` et les opérations. Un seul calcul sert à montrer et à écrire. L'écriture passe par `write`, `via: 'import'`.
- Serveur : `POST /import/:model/look` et `POST /import/:model` (cinquante lignes à la fois, chacune une fois grâce à `once`),
  `POST /export/:model` avec la question de la liste ; noms des personnes et des agents donnés par l'entreprise.
- Écran : `features/in-out/` : fenêtre d'import, fenêtre d'export, feuille à imprimer. Entrées dans « Autres gestes ».
- Essais : cases (français, anglais), comparaison, droits, deux fois le même fichier ; navigateur sur les treize critères.
