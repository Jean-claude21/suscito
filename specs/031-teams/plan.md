# Plan · 031-teams

- **`work/domain`** : `TeamDefinition` gagne `lead`, `roles` (`id`, `name`, `does`, `who`) et `objective`. Un rôle
  porte sa clé : le renommer ne perd pas ses attributions.
- **`work/teams`** : une seule porte, `saveTeam`. Elle vérifie, puis fait suivre les attributions des rôles qui ont
  changé de main. L'équipe au-dessus est une colonne (`teams.parent_id`) ; un verrou par entreprise empêche deux
  enregistrements croisés de fermer une boucle.
- **`work/holders`** : `attributions.team_id` et `role_id`, hors de la définition versionnée : ranger une
  attribution ailleurs ne change pas le travail.
- **`work/telling`** : la partie « équipe » de la consigne dit rôle, responsable, équipe au-dessus, objectif et qui
  répond de quoi. Le serveur donne `list_teams` à tous les agents.
- **`server/apps`** : la forme d'une application porte ces liens ; qui est une personne devient celui qui installe.
- **Écrans** : la page d'une équipe montre l'objectif puis les rôles, chacun avec ses attributions, comme la
  maquette. Le formulaire garde le nom, la raison d'être, l'équipe au-dessus, le responsable et les membres ;
  l'objectif et chaque rôle se règlent à leur place.
