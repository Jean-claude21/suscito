# Plan · 044-lists

## Le chemin

- **Compter plusieurs filtres en une demande** : `base.counts` reçoit un filtre commun et une liste de filtres, et rend un nombre
  pour chacun, par la même porte que `list`. Les étapes viennent de `summary`, déjà partagé par champ.
- **Ce que l'on propose sans réglage** : `quickOf(fields)` dans `@kete/views/fits` lit les champs. Un champ « personne » donne
  « À moi », une date donne « Sept prochains jours », un choix d'étape donne les étapes. Aucun nom de table n'y entre.
- **Ce que l'on garde pour tous** : `Page.quick`, un nom et des conditions. Il voyage dans le fichier de l'application, sauf ce qui
  nomme quelqu'un ou une fiche d'ici.
- **Ce qui est à soi** : `looks`, une ligne par personne et par endroit (une page, une vue, une table) : l'ordre et les colonnes.
  Il se pose par-dessus la vue ; la vue ne change pas.
- **L'adresse** porte `step` et `quick`, avec `view`, `part` et `record` : recharger ou donner le lien montre la même chose.
- **Un chiffre** mène à sa vue avec `as=list` : les conditions de la vue font la liste, donc le même compte.

## Où

| Où                                             | Ce qu'il tient                                            |
| ---------------------------------------------- | --------------------------------------------------------- |
| `packages/base/{query,reading}.ts`             | `Counts`, `counts`                                        |
| `packages/views/{page,fits}.ts`                | `Quick`, `Page.quick`, `quickOf`                          |
| `apps/server/migrations/0014_looks.sql`        | La façon de lire de chacun, fermée aux autres entreprises |
| `apps/server/src/features/views/looks.ts`      | Lire, poser, effacer la sienne                            |
| `apps/web/src/features/views/quick.tsx`        | Les filtres d'un geste et leurs nombres                   |
| `apps/web/src/features/views/my-look.tsx`      | Trier, choisir et ranger ses colonnes                     |
| `apps/web/src/features/views/{page,lines}.tsx` | L'adresse, la barre, le pied                              |
