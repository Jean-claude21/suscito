# Suscito

Une entreprise, ses personnes et ses agents, dans un même endroit : les messages arrivent, les fiches
se remplissent, un agent prépare, une personne décide, et tout se retrouve.

Suscito est la première application construite sur les **modules Kete**. Chaque module sert aussi
ailleurs : il ne connaît ni Suscito, ni un métier.

| Dossier            | Rôle                                                                       |
| ------------------ | -------------------------------------------------------------------------- |
| `packages/core`    | Transactions par espace, migrations, erreurs codées                        |
| `packages/base`    | Modèles, fiches, sources, historique annulable                             |
| `packages/work`    | Agents, attributions, dossiers, bus de faits, approbations                 |
| `packages/agents`  | Brancher un agent par ACP, avec l'abonnement de la personne                |
| `packages/testing` | Bases jetables pour les essais                                             |
| `apps/server`      | L'application : comptes, droits, API, porte MCP                            |
| `apps/machine`     | Le programme qui tourne sur la machine d'une personne et fait agir l'agent |
| `apps/web`         | Les écrans                                                                 |

> En construction : les modules, le serveur et la machine sont faits et essayés avec un vrai agent. Les
> écrans (`apps/web`) restent à faire.

## Démarrer

Node 22.18 ou plus, pnpm, et une base Postgres 17.

```
pnpm install
cp .env.example .env
pnpm check
pnpm test
```

`KETE_TEST_DATABASE_URL` doit pointer un serveur Postgres où l'on peut créer des bases ; sans elle,
les essais qui touchent la base sont sautés sur un poste, et refusés en CI.

À lire : [architecture](docs/ARCHITECTURE.md), [règles d'exécution](docs/RULES.md),
[décisions](docs/DECISIONS.md), et les critères de chaque étape dans `specs/`.
