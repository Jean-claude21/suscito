# Plan

- `@kete/base` : deux genres de plus, `lines` et `serial` ; sur chaque champ `section`, `show`, `start`, et
  `calc` sur nombre et montant ; sur le modèle `freeze`. Un fichier par sujet : `lines.ts`, `starting.ts`,
  `serials.ts`, `freeze.ts`, `linked.ts`, `blocks.ts`.
- `@kete/base/form` : ce qui est montré et ce qui est calculé, sans base ni serveur. Le navigateur et le moteur
  lisent la même fonction : le total affiché pendant la saisie est celui qui sera gardé.
- Les valeurs de départ sont écrites dans l'opération elle-même (`filled`) : une proposition acceptée demain
  donne ce qui a été montré aujourd'hui. Elles n'ont pas de source : personne ne les a dites.
- Un numéro est donné par un compteur, dans la transaction. La comparaison d'une proposition l'ignore.
- `@kete/work` : une discussion par fiche, sur le patron de celle d'une équipe (`cases.record_id`).
- Fichiers : une place `joined`, à part des champs Fichier.
- Migrations : `base/0004_rich.sql`, `work/0015_records.sql`.
- Écrans : `features/base` ; la saisie des lignes et l'éditeur de réglages ont leur fichier.
