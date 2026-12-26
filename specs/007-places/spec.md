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

| N°  | Critère                                                                                      | État    |
| --- | -------------------------------------------------------------------------------------------- | ------- |
| 1   | Deux machines d'une même personne : chaque travail est fait une fois, l'une relaie l'autre   | à faire |
| 2   | Un agent placé sur une machine et un abonnement ne pense que là                              | à faire |
| 3   | Une vraie sandbox se prépare depuis l'écran, et donne un lien et un code                     | à faire |
| 4   | Endormie, elle se réveille seule pour un vrai message, le traite, puis se rendort            | à faire |
| 5   | Un travail en cours n'est jamais coupé par le sommeil                                        | à faire |
| 6   | Un compte non autorisé ne peut pas créer de sandbox, même en appelant le serveur             | à faire |
| 7   | Machine retirée : sa clé est refusée ; sandbox retirée : elle n'existe plus chez l'hébergeur | à faire |
| 8   | Le lien et le code n'apparaissent ni en base ni dans un journal, et vont à la bonne personne | à faire |
| 9   | Un ordinateur se relie avec une seule commande                                               | à faire |
| 10  | L'écran, sur ordinateur et téléphone, en français et en anglais, sans défaut d'accessibilité | à faire |
