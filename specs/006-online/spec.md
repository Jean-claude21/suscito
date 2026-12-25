# 006 — En ligne

**Branche** : `006-online-staging` | **Créée** : 2026-12-26 | **État** : en cours

Une image pour tous les environnements ; staging se met à jour à chaque fusion dans `staging`.

## Récits

### Récit 1 — S'en servir sans rien installer du serveur (P1)

1. **Étant donné** l'adresse de staging, **quand** je crée un compte, **alors** j'entre, et mon mot de passe
   oublié m'arrive par un vrai e-mail.
2. **Étant donné** ma machine reliée à cette adresse, **quand** un message arrive, **alors** mes agents le
   traitent et l'écran bouge tout seul.

### Récit 2 — Livrer sans geste (P1)

1. **Quand** une PR est fusionnée dans `staging`, **alors** la nouvelle version est en ligne, et `/health` dit
   laquelle.

## Exigences

- **FR-001** : `/health` ne touche jamais la base ; `/health/db` la vérifie.
- **FR-002** : Le rôle de l'application n'échappe pas aux règles de chaque espace ; sinon le serveur ne
  démarre pas.
- **FR-003** : Aucun secret dans le dépôt, l'image ou les journaux, ni de clé d'administration chez GitHub.
- **FR-004** : Une version qui ne répond pas ne remplace pas la précédente.
- **FR-005** : Aucune tâche ne tient la base éveillée.

## Critères et résultats

| N°  | Critère                                                                                  | État    |
| --- | ---------------------------------------------------------------------------------------- | ------- |
| 1   | L'image se construit et démarre ; `/health` répond avec le commit, sans toucher la base  | à faire |
| 2   | `/health/db` répond ; le rôle de l'application n'échappe pas aux règles de chaque espace | à faire |
| 3   | Un compte créé en ligne, les écrans servis en HTTPS, le cookie protégé                   | à faire |
| 4   | Un vrai e-mail (mot de passe oublié) arrive et son lien marche                           | à faire |
| 5   | Une machine reliée au serveur en ligne fait passer un message de bout en bout            | à faire |
| 6   | La ligne directe tient derrière le proxy : un écran bouge sans être rechargé             | à faire |
| 7   | Une fusion dans `staging` met en ligne sans geste                                        | à faire |
| 8   | La base s'endort quand personne ne travaille                                             | à faire |
