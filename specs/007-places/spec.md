# 007 — Où pensent les agents

**Branche** : `007-places` | **Créée** : 2026-12-26 | **État** : en cours

Demande de l'auteur : un agent peut penser sur son ordinateur, sur son serveur, ou dans une sandbox fournie ;
une personne peut avoir plusieurs machines. La sandbox d'abord : c'est elle que l'auteur utilisera.

## Constat

Une personne n'a qu'une machine, et il faut installer un dépôt pour la relier. PC éteint, plus rien ne pense.

## Récits

### Récit 1 — Rien à installer (P1)

1. **Étant donné** mon compte, **quand** je choisis « Une sandbox fournie », **alors** elle se prépare, me donne
   un lien et un code, et je connecte mon abonnement sur le site de son fournisseur.
2. **Étant donné** ma sandbox endormie, **quand** un message arrive, **alors** elle se réveille, travaille, puis
   se rendort.

### Récit 2 — Plusieurs machines (P1)

1. **Étant donné** mon ordinateur et ma sandbox, **quand** l'un est éteint, **alors** l'autre prend le travail.
2. **Étant donné** un agent, **quand** je choisis sa machine et son abonnement, **alors** il ne pense que là.

### Récit 3 — Une ligne à coller (P2)

1. **Étant donné** mon ordinateur ou mon serveur, **quand** je colle la commande donnée, **alors** il est relié.

## Exigences

- **FR-001** : Un seul programme pour les trois endroits ; seul change qui l'allume.
- **FR-002** : La connexion de l'abonnement reste là où l'agent pense. Le serveur ne la lit ni ne la garde ; il
  ne fait que passer le lien et le code, sans les écrire en base ni dans un journal.
- **FR-003** : Un travail n'est pris qu'une fois, même par deux machines au même instant.
- **FR-004** : Une sandbox appartient à une seule personne et n'est ouverte qu'aux comptes autorisés.
- **FR-005** : Sans travail, la sandbox dort. L'endormir ne coupe jamais un travail en cours.
- **FR-006** : Retirer une machine éteint sa clé aussitôt ; retirer une sandbox l'efface, connexion comprise.
- **FR-007** : Aucun nom d'hébergeur dans le dépôt ni à l'écran : on dit « sandbox ».
- **FR-008** : Un agent dont la machine est retirée le dit, et ne pense pas ailleurs sans qu'on le choisisse.

## Critères et résultats

Essais du 26 décembre 2026 : avec un faux hébergeur dans la suite, puis avec une vraie sandbox sur staging.

| N°  | Critère                                                                                      | État                                                                                                                                                  |
| --- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Deux machines d'une même personne : chaque travail est fait une fois, l'une relaie l'autre   | réussi, avec des programmes d'essai                                                                                                                   |
| 2   | Un agent placé sur une machine et un abonnement ne pense que là                              | réussi, avec des programmes d'essai                                                                                                                   |
| 3   | Une vraie sandbox se prépare depuis Suscito, et donne un lien et un code                     | réussi : prête en 13 s, lien et code en 1,7 s                                                                                                         |
| 4   | Endormie, elle se réveille seule pour un vrai message, le traite, puis se rendort            | **reste à finir** : sommeil et réveil réels réussis (code rendu 3,6 s après la demande) ; le message attend qu'une personne y connecte son abonnement |
| 5   | Un travail en cours n'est jamais coupé par le sommeil                                        | réussi en suite ; à revoir avec un vrai message, comme 4                                                                                              |
| 6   | Un compte non autorisé ne peut pas créer de sandbox, même en appelant le serveur             | réussi                                                                                                                                                |
| 7   | Machine retirée : sa clé est refusée ; sandbox retirée : elle n'existe plus chez l'hébergeur | réussi, vu chez l'hébergeur                                                                                                                           |
| 8   | Le lien et le code n'apparaissent ni en base ni dans un journal, et vont à la bonne personne | réussi                                                                                                                                                |
| 9   | Un ordinateur se relie avec une seule commande                                               | réussi sur Windows ; macOS et Linux non essayés, hors la sandbox, qui est un Linux                                                                    |
| 10  | L'écran, sur ordinateur et téléphone, en français et en anglais, sans défaut d'accessibilité | réussi pour les écrans et les noms des champs ; lecteur d'écran non essayé                                                                            |

### Ce que la vraie sandbox a montré

- Chercher si un programme tourne par son nom trouve aussi la commande qui cherche. Un verrou le dit mieux.
- Une mise en ligne pendant une préparation la perdait. Le serveur suivant la reprend, avec une clé neuve.
- Un serveur qui s'arrête n'attend plus une sandbox : cette attente coupait le site quelques secondes.
