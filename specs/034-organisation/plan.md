# Plan · 034-organisation

## Données

`projects` (`0018_projects.sql`, module `work`) : `id`, `space_id`, `name` unique par espace, `definition` en JSON
vérifié (`ProjectDefinition`), `created_at`. RLS comme `teams`. Les membres portent leur rôle ; les étapes ont leur
clé, pour cocher l'une sans réécrire les autres. `0012_pins_project.sql` (application) ajoute la sorte `project`.

## Serveur

- `packages/work/projects.ts` : lire, enregistrer, supprimer, cocher (ligne verrouillée), quitter.
- `GET /work` donne aussi les projets : un seul signal, `work`, rafraîchit tout ce qui parle de la structure.
- `POST /projects`, `DELETE /projects/:id`, `PUT /projects/:id/steps/:step` `{done}`.
- `structure.ts` : un agent lit ses projets dans ses consignes ; `list_projects` et `finish_step` pour la suite.

## Écrans

- `features/organisation/` : `drawing.ts` (fonction pure : places des cartes, traits, échanges ; essayée seule),
  `who.tsx`, `team-panel.tsx`, `link-form.tsx`, `list.tsx` (téléphone), `page.tsx`. La page `/diagram` garde son
  adresse, prend le nom d'organigramme et la vue dans `?view=`.
- `features/attributions/canvas.tsx` : une colonne par équipe quand il y en a une.
- `features/projects/` : page, formulaire, étapes, bande sous le dessin.
- `features/teams/teams.tsx` : la table de tous.

## Vérifications

Fonction pure du dessin (1 à 24 équipes, plusieurs niveaux, aucun recouvrement) ; module sur une vraie base ;
routes et rôles ; navigateur, captures relues ; essai en ligne avec un vrai agent.
