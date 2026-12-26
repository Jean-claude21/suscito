# Plan

- `packages/work/base-tools` : les outils de la base, les mêmes pour un agent et pour un assistant (repris de `tools`).
- `apps/server/src/platform/mcp` : lire et répondre au protocole, partagé avec la porte des machines.
- `apps/server/src/features/assistants` : `assistants` (table, jetons, droits), `oauth` (annonce, inscription, code,
  jeton), `tools`, `door`, `routes`. Une seule adresse, `/mcp`, pour les machines et les assistants.
- Une inscription ne s'écrit nulle part : l'identifiant rendu contient le nom et les adresses, signés.
- `messages.through` et `changes.via` portent le nom de l'assistant.
- Écrans : `features/assistants`, la page `/allow` et une partie de Connexions.
