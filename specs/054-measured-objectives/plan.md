# Plan · 054-measured-objectives

- `packages/goals`, nouveau module sur `base` seul : `goals`, `goal_points` (un relevé par jour), `goal_words` (ce que l'on en dit).
  Le lieu d'un objectif est une étiquette et un identifiant (`team`, `project`) que le module ne connaît pas. `standing()`, sans base,
  dit où l'on en est.
- `packages/base/reading.ts` : `which`, qui dit pour des fiches données quelles conditions tiennent. Sert à dire pourquoi une fiche
  n'est pas comptée.
- `packages/work` : une option `aims`, ce que visent une équipe et un projet, en mots. Lue dans les consignes et dans `list_teams`,
  `list_projects`. Un projet garde les `pages` qui lui servent.
- `apps/server/features/goals` : qui voit, qui change ; les adresses. Le total se calcule hors de la portée de qui regarde ; les fiches
  se lisent avec ses droits. Après un changement de fiches, un relevé s'écrit à côté de la réponse, jamais dans sa transaction.
- `apps/server/features/drafts` : une phrase devient une proposition, lue avec le nom des tables et de leurs champs.
- `apps/web/features/goals` : la liste, la page, la courbe, le formulaire et son aperçu, les fenêtres ; ce que montrent Aujourd'hui,
  l'équipe, le projet et la personne.
- Essais : module (calculs et bornes), serveur (droits, compte, relevés, agents, phrase), navigateur (gestes, écran déjà ouvert,
  largeurs, clavier).
