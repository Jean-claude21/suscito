# Plan · 047-agent-in-pages

- `packages/work` : `messages.pointed` (migration 0024) : `{label, holds: [{label?, model, record?, field?, where, measure?,
parts}]}`. Douze au plus. Rien n'en reste quand le message est repris. L'agent le lit dans la conversation avec l'outil qui
  convient (`read_with`).
- `apps/server/.../talks/pointed.ts` : relit chaque adresse avec les droits de la personne (fiche, champ, question), et met la
  personne à la place de « moi ». `POST /talks` et `/cases/:id/say` la prennent.
- `packages/views/task.ts` : une tâche `{id, model, name, say, agent, wait}`. Colonne `apps.tasks` (migration 0016).
  `tasks.set` donne toutes celles d'une table ; dans le menu, seules celles des tables ouvertes. Paquet, lecture et installation
  d'un fichier les portent ; `agent` vide : celui de l'application.
- Écran, `features/asking/` : ce qui est ouvert (un par application, gardé par l'onglet), le panneau à côté de la page, le menu
  sur un bloc, le mode « montrer », la fenêtre des tâches. Le panneau reprend la conversation telle qu'elle existe.
- Ce que l'on peut montrer porte `data-pt` (l'adresse, posée par `pointed()`), et les fiches des formes `data-row`. Le mode
  « montrer » ne connaît que ces deux marques.
- Essais : serveur sur 2, 6, 7, 8, 9 ; navigateur sur 1, 3, 4, 5, 10, 11.
