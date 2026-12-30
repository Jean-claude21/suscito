# Plan · 048-sales

- **Champ réuni** : `calc: { gather: [{ way: 'add'|'less', model, by, lines?, of?, where }] }` sur un nombre ou un montant. La valeur est
  gardée dans la fiche, comme les autres calculs : lire, filtrer, trier et résumer ne changent pas. `packages/base/gather.ts`
  la recalcule à la fin de chaque écriture, d'une seule requête par terme, après avoir tenu les fiches qui la reçoivent.
  Ce qu'elle entraîne (`followed`) est dit à `onChange`, sans être écrit dans l'histoire comme un geste de quelqu'un.
- **Annuler, accepter** : la comparaison avec ce qui était laisse de côté ce qui est réuni et ce qui en dépend ; on recalcule après.
- **Part** : colonne `calc: { share: <champ>, by: <colonne> }`. Arrondi cumulé dans `@kete/sums`, le même au navigateur et au serveur.
  L'ordre des calculs suit les dépendances entre champs et colonnes.
- **Remplacement** : `instead: <champ>` sur un calcul de champ.
- **Numéro** : un champ numéro qui a une condition d'affichage n'est posé que lorsqu'elle est remplie.
- **Fichier d'application** : `papers` ; les tables que lit un champ réuni partent avec lui.
- **Étape** : une condition sur un champ réuni marche déjà ; seul le réveil lit aussi `followed`.
- **Ventes** : `apps/server/src/features/apps/ready/sales.ts` (structure) et ses textes par langue.
