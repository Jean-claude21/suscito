# Architecture

## 1. Qui connaît qui

```mermaid
flowchart BT
  core[core]
  base[base] --> core
  base --> sums
  work[work] --> base
  work --> core
  views[views] --> base
  goals[goals] --> base
  pieces[pieces] --> base
  pieces --> sums[sums]
  work --> pieces
  files[files] --> core
  tools[tools] --> core
  push[push] --> core
  agents[agents, ACP] --> core
  server[apps/server] --> work
  server --> files
  server --> paper
  server --> tools
  server --> push
  server --> views
  server --> goals
  machine[apps/machine] --> agents
  chat[chat, écrans] --> ui[ui, écrans]
  chat --> writing[writing, écrans]
  writing --> ui
  iui --> writing
  displays[displays, écrans] --> ui
  iui[intelligent-ui, écrans] --> displays
  iui --> sums
  web[apps/web] --> chat
  web --> iui
  web --> displays
  web --> ui
  web -. HTTP .-> server
  machine -. HTTP + MCP .-> server
```

La flèche se lit « connaît ». Elle ne remonte jamais. `scripts/check-rules.mjs` le vérifie dans la CI,
ainsi que d'autres règles : un module ne nomme aucun métier, chaque table est protégée par ligne,
chaque module n'expose que `index.ts` et ce qu'il ouvre au navigateur (`IN_BROWSER`, sans moteur derrière), aucun fichier ne dépasse 500 lignes.

## 2. Les modules

| Module           | Reçoit de l'application                                      | Rend                                                                                                                                                 |
| ---------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `base`           | un espace, un accès (niveau, champs cachés)                  | modèles, fiches, historique, annonce des changements                                                                                                 |
| `work`           | une base, une façon de prévenir                              | dossiers, travaux à faire, demandes, faits                                                                                                           |
| `files`          | un espace, un rangement (écrire, lire, retirer)              | des fichiers, leurs endroits, leur texte                                                                                                             |
| `copies`         | l'adresse d'une base, un dossier, une clé qui scelle         | une copie par nuit, son état, et la base remise dans une autre, vide                                                                                 |
| `paper`          | un document décrit                                           | des pages dessinées, et le même document en PDF                                                                                                      |
| `tools`          | une base, une clé pour chiffrer, le nom de l'application     | les services reliés, ce qui y est permis, leurs réponses                                                                                             |
| `push`           | une base, un secret, une façon d'atteindre le monde          | les appareils d'une personne, prévenus par un message chiffré                                                                                        |
| `agents`         | une commande d'agent, une porte MCP, une consigne            | le déroulé et la fin d'un passage                                                                                                                    |
| `views`          | une base                                                     | des vues enregistrées et des tableaux de bord, avec ce qui en reste utilisable                                                                       |
| `goals`          | une base                                                     | des objectifs qui comptent des fiches et d'où vient le chiffre ; des paris jugés sur un critère écrit avant ; la revue et ce que l'on voit au dehors |
| `ui`             | des données et des gestes, jamais une adresse ni une requête | les composants, un lecteur de Markdown, un lecteur de fichiers                                                                                       |
| `writing`        | un texte, son nom, sa limite                                 | le champ où un long texte s'écrit mis en forme, gardé en Markdown exact                                                                              |
| `chat`           | des messages et des gestes                                   | la discussion entière, avec ses fichiers et ce qui est en train de se faire                                                                          |
| `displays`       | des fiches, des champs et des gestes                         | table, colonnes, calendrier, frise, galerie, graphique, chiffre                                                                                      |
| `sums`           | des colonnes et des lignes                                   | colonnes calculées et totaux, exacts, les mêmes au serveur et à l'écran                                                                              |
| `pieces`         | la description d'un agent, puis la réponse d'une personne    | la pièce vérifiée, la réponse vérifiée, ce qui a changé                                                                                              |
| `intelligent-ui` | une pièce, et comment remplir un champ ou trouver une image  | la pièce à lire ou à corriger sur place                                                                                                              |

Une fonction entre dans un module quand deux applications en ont besoin. Avant, elle reste dans
l'application.

## 3. Dans une application

```
apps/web/src/        main, routes, shell
  features/<nom>/    un dossier par besoin : talks, base, cases, agents…
  shared/            ce que toutes se partagent : appels, ligne en direct, visages
apps/server/src/     main, server, app (assemble), engine (relie les modules au monde)
  features/<nom>/    ses adresses et ce qu'elles font
  platform/          réglages, e-mail, ligne en direct, pages
```

Une fonctionnalité n'entre dans une autre que par son `index.ts`. Une nouvelle application garde les
modules et n'écrit que ses propres `features/`.

### Où ranger

Avant d'écrire une ligne, on lui trouve sa place :

| Ce que l'on écrit                                   | Où                                                                   |
| --------------------------------------------------- | -------------------------------------------------------------------- |
| Utile à deux applications, sans rien savoir d'elles | un module de `packages/`                                             |
| Un besoin de cette application                      | `features/<nom>/`, écran, style et adresses compris                  |
| Un geste que plusieurs besoins partagent            | `shared/` ou `platform/`                                             |
| Un usage, un métier                                 | des données : modèles, attributions, compétences. Jamais du code     |
| Un style                                            | à côté de son écran ; dans `styles/` seulement s'il sert à plusieurs |

- Un fichier porte une seule responsabilité, dite par sa première ligne quand son nom ne suffit pas.
- Au-delà de 500 lignes, il en porte plusieurs : on le découpe par ce qu'il contient, pas au milieu. La CI
  refuse la fusion. Les essais et les textes ne sont pas comptés.
- Une fonctionnalité qui part emporte son dossier, et rien d'autre ne casse.
- Ce qui ne sert plus est retiré dans la même fusion.

## 4. Une machine par personne

L'agent tourne avec l'abonnement de la personne, sur sa machine à elle. Le serveur ne détient jamais
cet abonnement ni ses jetons.

```mermaid
sequenceDiagram
  participant S as Serveur
  participant M as Machine de la personne
  participant A as Agent (ACP)
  S-->>M: un travail est prêt (connexion ouverte, rien n'est interrogé en boucle)
  M->>S: je le prends
  S->>M: consigne et porte MCP valable pour ce travail seulement
  M->>A: ACP
  A->>S: MCP : lire le dossier, écrire, publier le résultat
  S-->>A: accepté, refusé avec la raison, ou en attente d'une personne
  M->>S: fini, bloqué ou limite atteinte
```

Le droit d'agir est vérifié par le serveur, hors de l'agent. La porte MCP d'un travail ne donne accès
qu'à l'espace, au dossier et aux actions de cette attribution, et se ferme avec lui.

## 5. La base peut dormir

Aucune boucle n'interroge la base. Un fait ou une décision réveille ce qui l'attend. Un seul réveil est
programmé en mémoire, pour la prochaine échéance connue, relu au démarrage. `/health` ne touche pas la
base ; `/health/db` la vérifie.

## 6. La base peut être retrouvée

Une fois par nuit, à deux heures (temps universel), `@kete/copies` copie toute la base dans un dossier
du serveur, chez un autre hébergeur que la base. La copie est scellée par une clé qui ne sait pas
l'ouvrir ; celle qui ouvre n'est pas sur le serveur. Quatorze jours sont gardés. Une nuit manquée est
rattrapée au démarrage, un échec est repris deux fois, et `/health/copies` répond 503 quand la dernière
copie entière a plus de vingt-six heures.

Pour remettre une copie dans une base vide, et y essayer les migrations de cette version :

```
DATABASE_OWNER_URL=… COPIES_OPEN=… node apps/server/src/restore.ts <copie> --migrate
```

Les fichiers joints ne sont pas dans cette copie.
