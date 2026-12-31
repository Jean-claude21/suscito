# Plan · 059-invoices

- `packages/sums` : `grouped`, une ligne par valeur d'une colonne, les montants additionnés ; un montant
  peut arriver à un total donné à côté, réparti au centime.
- `packages/base` : le calcul `{ group, by, take }` d'un champ `lines` (`fields.ts`, `form.ts`, `shape.ts`),
  dit aux agents comme calculé (`describe.ts`). `serialOf` : où est le numéro d'une table ; `linked` le rend.
- `apps/server/src/features/papers` : `earlier` (le lien commun, les champs montrés) ; un lien vers une
  fiche numérotée s'écrit avec son numéro ; un montant réuni qui vaut zéro ne s'écrit pas.
- `apps/server/src/features/apps/ready` : `sales-tables.ts` (les champs), `sales.ts` (pages, suites,
  documents) ; la table « Avoirs », et la suite qui en crée un quand une facture partie est annulée.
- `apps/web/src/features/base/group-pick.tsx` : régler des lignes regroupées. `values.tsx`, `inputs.tsx`,
  `around-record.tsx` : le numéro devant le nom, et la recherche par numéro.
- `apps/web/src/features/papers/settings.tsx` : régler le rappel.
