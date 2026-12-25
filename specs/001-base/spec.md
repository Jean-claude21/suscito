# 001 — Base

**Branche** : `001-base` | **Créée** : 2026-12-25 | **État** : dans `staging`

> Mise au format Spec Kit le 2026-12-25, **après le code** : au départ, seuls les critères étaient écrits
> avant les essais. Les récits et les exigences décrivent ce qui est fait.

La base de données d'une entreprise, qui se construit au fil du travail.

## Récits

### Récit 1 — Garder ce que l'on sait (P1)

Une personne ou un agent crée un modèle, puis des fiches. Chaque valeur dit d'où elle vient.

1. **Étant donné** un modèle, **quand** un agent écrit une valeur lue dans un message, **alors** la fiche garde cette source.

### Récit 2 — Reprendre la main (P1)

Une personne accepte une proposition, corrige, annule.

1. **Étant donné** une valeur dite par une personne, **quand** un agent veut la changer, **alors** il propose et rien ne bouge.
2. **Étant donné** un changement suivi d'un autre au même endroit, **quand** on l'annule, **alors** c'est refusé.

### Récit 3 — Partir avec ses données (P2)

Tout s'exporte en CSV.

1. **Étant donné** une valeur qui commence par « = », **quand** on ouvre l'export, **alors** le tableur n'exécute rien.

## Exigences

- **FR-001** : Sept genres de champ : texte, nombre, montant, date, choix, oui ou non, lien.
- **FR-002** : Un changement passe entier ou pas du tout.
- **FR-003** : Quatre sources : dite, lue, déduite, confirmée.
- **FR-004** : Un champ caché n'existe pas pour qui ne le voit pas.
- **FR-005** : Filtres et tris faits par la base de données.

## Critères et résultats

Critères écrits avant les essais ; preuve : `packages/base/*.test.ts`, sur une vraie base Postgres.

| N°  | Critère                                                                       | État   |
| --- | ----------------------------------------------------------------------------- | ------ |
| 1   | Une écriture passe entière ou pas du tout                                     | réussi |
| 2   | Un espace ne lit ni n'écrit chez un autre                                     | réussi |
| 3   | Une proposition n'écrit rien, puis s'applique telle que montrée               | réussi |
| 4   | Seule une personne décide et confirme                                         | réussi |
| 5   | Un agent ne remplace pas ce qu'une personne a dit                             | réussi |
| 6   | Une annulation rend l'état d'avant, et refuse si quelque chose a suivi        | réussi |
| 7   | La même clé n'écrit qu'une fois, même quatre fois au même moment              | réussi |
| 8   | Un champ caché n'apparaît ni en lecture, filtre, tri, recherche ou historique | réussi |
| 9   | Un champ retiré puis remis retrouve ses valeurs                               | réussi |
| 10  | Les pages ne perdent ni ne répètent personne, valeurs vides comprises         | réussi |
| 11  | 20 000 fiches : une page triée et une recherche en moins de 2 secondes        | réussi |
| 12  | Un export n'exécute rien dans un tableur                                      | réussi |
