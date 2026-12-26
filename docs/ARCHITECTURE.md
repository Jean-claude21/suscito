# Architecture

## 1. Qui connaît qui

```mermaid
flowchart BT
  core[core]
  base[base] --> core
  work[work] --> base
  work --> core
  files[files] --> core
  agents[agents, ACP] --> core
  server[apps/server] --> work
  server --> files
  machine[apps/machine] --> agents
  web[apps/web] --> ui[ui, écrans]
  web -. HTTP .-> server
  machine -. HTTP + MCP .-> server
```

La flèche se lit « connaît ». Elle ne remonte jamais. `scripts/check-rules.mjs` le vérifie dans la CI,
ainsi que trois autres règles : un module ne nomme aucun métier, chaque table est protégée par ligne,
chaque module n'expose que `index.ts`.

## 2. Les modules

| Module   | Reçoit de l'application                                      | Rend                                                 |
| -------- | ------------------------------------------------------------ | ---------------------------------------------------- |
| `base`   | un espace, un accès (niveau, champs cachés)                  | modèles, fiches, historique, annonce des changements |
| `work`   | une base, une façon de prévenir                              | dossiers, travaux à faire, demandes, faits           |
| `files`  | un espace, un rangement (écrire, lire, retirer)              | des fichiers, leurs endroits, leur texte             |
| `agents` | une commande d'agent, une porte MCP, une consigne            | le déroulé et la fin d'un passage                    |
| `ui`     | des données et des gestes, jamais une adresse ni une requête | la discussion, le panneau, les composants            |

Une fonction entre dans un module quand deux applications en ont besoin. Avant, elle reste dans
l'application.

## 3. Une machine par personne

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

## 4. La base peut dormir

Aucune boucle n'interroge la base. Un fait ou une décision réveille ce qui l'attend. Un seul réveil est
programmé en mémoire, pour la prochaine échéance connue, relu au démarrage. `/health` ne touche pas la
base ; `/health/db` la vérifie.
