# Plan · 058-one-engine

- `packages/work/domain.ts` : le tenant `auto` ; `does` (créer ou changer, valeurs, une par ligne, qui en répond, demander avant) ;
  `wake.when` (conditions sur un résultat) ; `wake.after` (attente).
- `packages/work/doing.ts` : vérifier une étape, trouver la fiche de départ, préparer les valeurs, écrire. `packages/work/due.ts` :
  calculer une échéance, sans base.
- `packages/work/migrations/0025_steps.sql` : l'état `waiting` d'un passage, l'échéance attendue, la fiche de départ et ce qui a été
  créé ; la chaîne d'étapes automatiques d'un dossier.
- `packages/work/matters.ts` : un passage attend, puis part ; `launch` le remet à un agent, à une personne, ou l'exécute.
  `starts.ts` : ce qui ne remplit plus la condition perd son attente ; la chaîne arrête un cercle. `tidy.ts` : les attentes échues.
- `packages/base` : `holdsOn` (des conditions sur des valeurs qui ne sont pas une fiche, avec les règles des listes) et `mayHold`
  rendu visible.
- `apps/server/src/features/apps` : les étapes voyagent (`renamed`, `pack`, `install`).
- `apps/server/src/features/work` : la personne qui répond d'une étape est vérifiée ; ce qui se passe autour d'une fiche.
- `apps/web/src/features/attributions` : `doing.tsx` (créer ou changer, d'où vient chaque valeur), `wait.tsx` (attendre, seulement
  si), le dessin ; `apps/web/src/features/base/next-steps.tsx` : ce qui est demandé et prévu sur une fiche.
