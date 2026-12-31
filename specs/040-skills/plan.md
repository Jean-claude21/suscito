# Plan · 040-skills

## Données

Table `skills` du module `work` : nom unique par entreprise, `about`, `text`, `origin`, `everyone`. Un agent et une équipe
gardent dans leur définition la liste des identifiants. La migration crée une compétence par texte différent et remplace les
textes par leurs identifiants ; deux textes différents du même nom deviennent « nom » et « nom 2 ».

Les documents sont des fichiers du module `files`, à l'endroit `skill:<id>`.

## Modules et adresses

| Où                                | Ce qu'il tient                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------- |
| `packages/work/skills.ts`         | Garder, donner, retirer, supprimer ; celles d'un agent ; l'outil `open_skill`         |
| `packages/work/telling.ts`        | Un nom et un usage par compétence, au lieu du texte                                   |
| `apps/server/src/features/skills` | Adresses ; lire un fichier, un `.zip`, un lien (`fold.ts`, sans base : essayé seul)   |
| `features/files/tools.ts`         | Les documents des compétences de l'agent font partie de ce qu'il peut lire            |
| `features/apps`                   | Le fichier d'une application emporte ses compétences ; les anciens fichiers se lisent |
| `apps/web/src/features/skills`    | La liste, l'ajout, la relecture, la fenêtre d'une compétence                          |

## Lire ce qui vient de dehors

- Le serveur lit : le navigateur envoie un fichier, ou un `.zip` qu'il fait du dossier choisi.
- Un lien passe par `publicFetch` : `https`, adresse publique vérifiée à la connexion, réponse bornée. Une redirection
  est suivie trois fois au plus, chacune vérifiée.
- Un `.zip` : 60 fichiers, 5 Mo ouverts, aucun chemin qui sort du dossier, aucun fichier caché.
- Ce qui est lu est rendu à l'écran. Les documents attendent sans être donnés ; non repris, ils disparaissent en un jour.
