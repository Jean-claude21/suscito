# Plan

- `packages/base/rules.ts` : `Rule` (`key`, `name`, `when`, `hold`), ce qu'une règle demande en SQL,
  par les mêmes conditions que les listes (`query.ts`). `Condition` gagne `than` : un autre champ.
- `packages/base/unique.ts` et `0003_rules.sql` : la table `unique_values` (clé primaire : espace,
  modèle, champ, valeur). C'est la base de données qui départage deux écritures simultanées, pas nous.
- `base.ts` : après toutes les opérations d'un changement, liens, valeurs uniques, règles.
- `reading.ts` : `trial of rules` sur les vraies fiches, sans rien écrire ; `POST /models/:id/check`.
- `base-tools.ts` : les règles dans `describe_models`, et dans `propose_model`.
- Web : `features/base/filter.tsx` (venu de `views`, il sert aux deux), `rules-editor.tsx`, la case
  « Unique ».
- Applications : `rules` dans le fichier ; une règle qui nomme une personne ou une fiche n'y va pas.
