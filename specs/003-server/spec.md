# 003 — Serveur et machine

**Branche** : `003-server` | **Créée** : 2026-12-25 | **État** : dans `staging`

> Mise au format Spec Kit le 2026-12-25, **après le code** : au départ, seuls les critères étaient écrits
> avant les essais. Les récits et les exigences décrivent ce qui est fait.

L'application : comptes, entreprises, arrivée des messages, machine d'une personne.

## Récits

### Récit 1 — Entrer chez soi (P1)

Une personne crée un compte, une entreprise, et invite.

1. **Étant donné** une invitation, **quand** une autre adresse s'en sert, **alors** elle est refusée.

### Récit 2 — Un message entre (P1)

Un message déposé à l'adresse de l'entreprise ouvre un dossier.

1. **Étant donné** un message livré deux fois, **alors** un seul dossier existe.

### Récit 3 — Ma machine travaille (P1)

Le programme prend le travail et fait agir l'agent par ACP.

1. **Étant donné** un travail rendu, **quand** sa clé sert encore, **alors** elle est refusée.

## Exigences

- **FR-001** : Trois rôles : administre, participe, lit.
- **FR-002** : Mot de passe oublié, conditions acceptées et datées.
- **FR-003** : Le serveur ne garde de la clé d'une machine que son empreinte.
- **FR-004** : L'agent n'a ni terminal, ni fichier, ni variable du serveur.
- **FR-005** : Au repos, aucune question à la base.

## Critères et résultats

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
