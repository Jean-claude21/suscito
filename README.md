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

> En construction : les modules, le serveur, la machine et les écrans sont faits et essayés sur
> une adresse d'essai. La production existe, porte fermée : seules des adresses invitées y entrent.

## Démarrer

Node 22.18 ou plus, pnpm, et une base Postgres 17.

```
pnpm install
cp .env.example .env
pnpm check
pnpm test
```

Pour voir les écrans : `pnpm --filter @suscito/web build`, puis lancer le serveur, qui les sert. Pour
les modifier : `pnpm --filter @suscito/web dev` à côté du serveur. Leurs essais demandent Chrome :
`pnpm --filter @suscito/web e2e`.

`KETE_TEST_DATABASE_URL` doit pointer un serveur Postgres où l'on peut créer des bases ; sans elle,
les essais qui touchent la base sont sautés sur un poste, et refusés en CI.

À lire : [feuille de route](docs/ROADMAP.md), [constitution](.specify/memory/constitution.md), [architecture](docs/ARCHITECTURE.md), [règles d'exécution](docs/RULES.md),
[décisions](docs/DECISIONS.md), et les critères de chaque étape dans `specs/`.
