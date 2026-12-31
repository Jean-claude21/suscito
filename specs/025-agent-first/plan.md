# Plan : 025-agent-first

- `@kete/work` : `teams.ts` (table `teams`, définition `{name, purpose, members, skills}`), les équipes
  de l'agent dans `current` et dans ses consignes ; `cases` se filtre par agents.
- `@kete/files` : `made`, les fichiers écrits par des agents donnés.
- Serveur : `POST /teams`, `DELETE /teams/:id`, `team:` comme endroit d'un fichier, `/cases?agents=`,
  `/files?by=` ; ce qui change dans l'équipe se dit sur la ligne ouverte.
- `@kete/ui` : `Panel`, le panneau de côté, plein écran au téléphone.
- Écrans : `features/agents` donne le panneau et l'embauche ; `features/talks` donne la pièce (en-tête,
  discussion, panneau) ; `features/teams` les deux pages d'équipe. Les parties communes à un agent et à
  une équipe (documents, compétences, attributions, en cours) vivent dans `features/agents/parts.tsx`.
- Modifier passe par une fenêtre ; le panneau ne fait que montrer. Pas de navigation dans le panneau.
