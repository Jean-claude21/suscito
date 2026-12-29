# Plan · 043-pages

## Le chemin

- Une page est de la donnée : `{ id, name, aim, out, model?, views[], board? }`. Accueil et résultats montrent un tableau
  (`board`) ; les autres, une table et une ou plusieurs vues. Son schéma et ses règles (`page.ts`) sont dans `@kete/views`.
- L'application garde ses pages : `apps.pages`, avec `icon`, `holder`, `version` et `gone_at` (retirée, mais que l'on peut
  remettre). La migration donne des pages aux applications déjà là et range le reste dans une application par entreprise.
- Rien n'est nouveau dans les droits : ils restent posés par table. « Accès » les écrit pour toutes les tables d'une
  application, ou page par page. `GET /menu` ne rend que les pages dont la table, ou une vue du tableau, est ouverte.
- Une nouvelle forme de vue, `list` : une liste étroite, la fiche à côté. Elle sert partout où une vue sert.
- Les adresses : `/apps`, `/apps/new`, `/apps/<app>/<page>`, `/setup/<app>/<what>`, `/alone/<app>`. `/base/<table>` et
  `/boards/<tableau>` mènent à la page qui les montre ; sinon ils restent ce qu'ils étaient.
- « Seule » tient à l'onglet : l'adresse `/alone/<app>` le note dans l'onglet et ouvre l'application ; tous les liens y
  marchent sans changer d'adresse. Le lien partagé est celui-là.
- Une phrase devient un fichier d'application par le petit modèle, avec un schéma étroit (tables, champs, pages). Le
  serveur en fait un fichier ordinaire, relu et installé par le même chemin qu'un autre.

## Modules

| Où                                          | Ce qu'il tient                                                        |
| ------------------------------------------- | --------------------------------------------------------------------- |
| `packages/views/page.ts`                    | Ce qu'est une page, ses buts, ce qu'il faut pour chacun               |
| `packages/displays/list.tsx`                | La liste étroite                                                      |
| `apps/server/src/features/apps/pages.ts`    | Lire, changer, ajouter une page ; retirer et remettre une application |
| `apps/server/src/features/apps/sentence.ts` | D'une phrase à un fichier                                             |
| `apps/server/src/features/apps/ready/`      | Les huit applications prêtes, en données                              |
| `apps/web/src/features/apps/`               | La liste, la page, seule dans son onglet                              |
| `apps/web/src/features/setup/`              | « Configurer » et « Nouvelle application »                            |
| `apps/web/src/features/menu/`               | La seconde barre d'une application                                    |
