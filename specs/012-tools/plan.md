# Plan : 012-tools

- Module `packages/tools`, sans rien connaître de Suscito : `net.ts` (adresses publiques seulement, tailles et
  durées bornées, `undici`), `seal.ts` (AES-256-GCM), `service.ts` (le client officiel
  `@modelcontextprotocol/client`, OAuth compris), `connections.ts` (table `connections`, usages, droits).
- Aucun appel au réseau dans une transaction : lire, sortir, puis écrire.
- `work` : une réponse d'outil peut être `after` (faite une fois la transaction finie). Une action peut être
  `inner` (atteinte par un autre outil, toujours avec accord) et `answers` (ce qui revient vient du dehors, et
  l'agent de la discussion continue avec).
- Deux outils pour l'agent, quel que soit le nombre de services : `find_tools` et `use_tool`.
- Application : `features/tools` au serveur et à l'écran, dans « Connexions ». Clé `SECRETS_KEY`.
