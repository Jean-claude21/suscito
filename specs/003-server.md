# 003 — Agents, serveur et machine

Critères écrits avant les essais. Preuve : `packages/agents/*.test.ts` et `apps/server/test/*.test.ts`,
par de vraies requêtes HTTP, sur une vraie base Postgres.

| N°  | Critère                                                                                                        | État     |
| --- | -------------------------------------------------------------------------------------------------------------- | -------- |
| 1   | Un message arrive du dehors, une machine le traite, une personne accepte, l'envoi part une fois                | réussi   |
| 2   | Le client répond : sa réponse retrouve son dossier ; un inconnu qui copie la marque n'y entre pas              | réussi   |
| 3   | Le même message livré deux fois ne crée qu'un dossier                                                          | réussi   |
| 4   | Une personne d'une autre entreprise ne lit ni n'écrit rien, sur aucune route                                   | réussi   |
| 5   | Un lecteur lit et ne change rien ; un membre ne gère pas                                                       | réussi   |
| 6   | Une invitation ne sert qu'à l'adresse invitée, une seule fois ; il reste toujours un administrateur            | réussi   |
| 7   | Mot de passe oublié : le lien sert une fois et ferme les sessions ; conditions acceptées exigées               | réussi   |
| 8   | Un autre site ne peut pas écrire avec la session d'une personne                                                | réussi   |
| 9   | La clé d'un travail ne marche plus une fois le travail rendu ; une machine ne finit pas le travail d'une autre | réussi   |
| 10  | Un envoi incertain n'est pas refait seul ; un envoi refusé est signalé                                         | réussi   |
| 11  | Abonnement déconnecté : le travail attend, et reprend au retour de la machine                                  | réussi   |
| 12  | Au repos, le serveur ne pose aucune question à la base ; `/health` non plus                                    | réussi   |
| 13  | L'agent ne reçoit aucune variable du serveur, aucun terminal, aucun fichier                                    | réussi   |
| 14  | Un vrai agent, avec un vrai abonnement, fait la boucle complète                                                | voir 004 |
