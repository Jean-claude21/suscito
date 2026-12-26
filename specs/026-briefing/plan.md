# Plan

- **Pièce `points`** (`@kete/pieces`, `@kete/intelligent-ui`) : des éléments à lire, chacun avec où il se trouve
  et jusqu'à trois gestes. Générique : un agent peut la montrer dans toute discussion.
- **`packages/work/briefings.ts`** : table `briefings` (personne, agent, discussion, heure, demande, prochaine
  échéance, dernier passage) ; `runs.briefing_id` et `runs.since` ; `messages.useful`.
- La minuterie de 015 sert telle quelle : `tidy` rend aussi les points échus. Rien n'interroge la base.
- Outil `what_changed`, donné au seul passage d'un point, et outil `briefing` dans une discussion à deux.
- **Serveur** : `features/briefings` (lire, régler, maintenant, arrêter, juger).
- **Écran** : `features/briefings` (carte d'Aujourd'hui, réglage au côté de l'agent) ; les deux boutons d'avis
  sous le message, par une place que le chat prête.
