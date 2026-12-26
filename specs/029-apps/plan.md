# Plan

- `apps/server/src/features/apps` : `shape` (la forme du fichier, faite des formes des modules), `pack` (choisir,
  suivre les dépendances, ôter ce qui est propre à l'entreprise), `install` (vérifier, renommer, écrire en une
  transaction), `remove`.
- Les identifiants du fichier sont les siens : à l'installation, chacun reçoit un nouvel identifiant partout où il
  est cité. Une citation inconnue fait refuser le fichier.
- Les applications prêtes ont le même format, dans `features/apps/ready`, en deux langues. La première boucle y va, et
  son code disparaît.
- Table `apps` : ce qu'une installation a apporté, pour la montrer et la retirer.
- Écran : `features/apps`, un onglet de l'administration.
