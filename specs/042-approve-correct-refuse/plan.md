# Plan · 042-approve-correct-refuse

## Le chemin

- La réponse reste `refuse` avec un `text` : elle relance déjà l'agent. Rien de nouveau dans les adresses, aucune migration.
- La note du passage relancé porte en plus `redo` (la demande d'où elle vient) et `made` (ce qu'il avait fait).
- `ask` est le seul endroit où une demande naît. Quand le passage a une note `redo`, et que la nouvelle demande est de la même
  sorte (même action, même intitulé), elle reçoit `body.before` : `{ id, wish, version, values | effects }`. Une ancienne
  demande n'a qu'une suite ; elle en garde l'identifiant dans sa réponse (`next`).
- Refaire la même action pour la même raison est un seul acte. Seule exception : l'action que la personne vient de renvoyer,
  qui se demande de nouveau même identique.

## Modules

| Où                                            | Ce qu'il tient                                                    |
| --------------------------------------------- | ----------------------------------------------------------------- |
| `packages/work/redo.ts`                       | Ce qu'une version garde de la précédente                          |
| `packages/work/{answers,requests,passes}`     | La note, le lien, la clé de l'action                              |
| `packages/work/telling.ts`                    | Ce que l'agent lit : ce qu'il avait fait, ne changer que cela     |
| `apps/web/src/features/requests/moved.ts`     | Comparer deux textes, deux jeux de valeurs : pur, avec ses essais |
| `apps/web/src/features/requests/versions.tsx` | « Version 2 », la remarque, ce qui a changé                       |
| `apps/web/src/features/requests/wish.tsx`     | « Que doit changer Nora ? »                                       |
| `apps/web/src/features/requests/decide.tsx`   | Les réponses, sorties de `request.tsx`                            |
