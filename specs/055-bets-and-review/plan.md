# Plan · 055-bets-and-review

- `packages/goals` : `bet.ts` (ce qu'est un pari, le jugement sans base), `bets.ts` (écrire, commencer, refuser, repousser, conclure),
  `reviews.ts` (ce que l'on voit au dehors, ce que l'on décide). Tables `bets`, `goal_signs`, `goal_reviews`. Un objectif supprimé
  emporte ses paris en cours ; ce qui est appris reste, avec le lieu où cela l'a été.
- L'avant : la même mesure sur autant de jours avant le départ que le pari en durera ; sans champ de date, la mesure au départ.
- `apps/server/features/goals` : les adresses des paris et de la revue, les droits de l'objectif ; les outils d'un agent
  (`read_objectives`, `propose_bet`, `note_outside`). Une leçon et une compétence passent par `packages/work`, qui les garde déjà.
- `apps/web/features/goals` : les onglets En cours, Paris, Revue, Appris ; la page d'un pari, son formulaire, son bilan ; ce que montrent
  l'objectif, Aujourd'hui et la page d'un agent.
- Essais : module (jugement, périodes, ce qui ne bouge plus), serveur (droits, agents, leçons, compétences), navigateur.
