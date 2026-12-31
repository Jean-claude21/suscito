# Plan · 017-groups

- **`core`** : une transaction peut dire qui regarde (`inSpace(db, space, job, { viewer })`), lu par
  `kete_viewer()`. Sans regard, le moteur voit tout, comme avant.
- **`work`** : une discussion a des participants (`talk_members` : genre, identité, jusqu'où il a lu, suit
  tout ou seulement son nom). `cases.private` et `cases.team_id`. Les politiques de la base cachent à qui
  regarde une discussion privée dont il n'est pas, et tout ce qui en dépend.
- **Existant** : les discussions déjà ouvertes étaient visibles de tous ; elles le restent, avec leur
  auteur et leur agent pour participants.
- **Nommer** : le serveur lit `@Nom` dans le texte, parmi les présents, le plus long d'abord. Une seule
  règle, pour les personnes et pour les agents.
- **Se taire** : un outil `stay_silent`, donné dans un groupe seulement et refusé à qui est nommé.
- **`files`** : l'application dit quels endroits sont visibles ; un fichier se voit s'il est posé à un
  endroit visible.
- **`chat`** : proposer des noms en écrivant, montrer qui a lu, noms mis en avant.
- **Écrans** : la pièce d'un agent sert aussi pour une personne, un groupe, une équipe.
