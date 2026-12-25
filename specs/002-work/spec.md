# 002 — Work

**Branche** : `002-work` | **Créée** : 2026-12-25 | **État** : dans `staging`

> Mise au format Spec Kit le 2026-12-25, **après le code** : au départ, seuls les critères étaient écrits
> avant les essais. Les récits et les exigences décrivent ce qui est fait.

Les attributions, les dossiers et ce qui les fait avancer.

## Récits

### Récit 1 — Une affaire avance seule (P1)

Un message réveille une attribution, dont le résultat réveille la suivante.

1. **Étant donné** deux attributions reliées, **quand** un message arrive, **alors** la seconde commence quand la première a rendu son résultat.

### Récit 2 — Rien ne part sans accord (P1)

Une action demandée attend une personne, qui accepte, corrige ou refuse.

1. **Étant donné** une action sans règle, **quand** l'agent la demande, **alors** une personne est consultée.

### Récit 3 — L'affaire change en route (P1)

Une nouvelle information retire ce qui est devenu faux.

1. **Étant donné** une demande en attente, **quand** le besoin change, **alors** elle est retirée et refaite.

### Récit 4 — Quand cela coince (P2)

Une personne est prévenue, avec une issue.

1. **Étant donné** trois résultats refusés, **alors** une personne peut réessayer, répondre ou passer.

## Exigences

- **FR-001** : Un fait a un nom, une version, une source et des champs vérifiés.
- **FR-002** : Une attribution attend un seul fait ou tous.
- **FR-003** : Trois droits par action : seul, avec accord, jamais.
- **FR-004** : Une même action ne part jamais deux fois.
- **FR-005** : Un dossier finit avec les attributions de son début.

## Critères et résultats

Critères écrits avant l'application ; preuve : `packages/work/*.test.ts`, sur une vraie base Postgres.

| N°  | Critère                                                                                   | État   |
| --- | ----------------------------------------------------------------------------------------- | ------ |
| 1   | Un message mène à une action acceptée, chaque étape réveillant la suivante                | réussi |
| 2   | Un message reçu deux fois ne compte qu'une fois                                           | réussi |
| 3   | Un résultat faux est refusé avec la raison ; au troisième, une personne est appelée       | réussi |
| 4   | Le besoin change en route : la demande attend, puis est retirée si le résultat change     | réussi |
| 5   | Le besoin revient identique : la demande reste valable, personne n'est réveillé pour rien | réussi |
| 6   | La même action, pour la même raison, ne part jamais deux fois, même après un arrêt        | réussi |
| 7   | Une action dont on ne sait pas si elle est partie est confiée à une personne              | réussi |
| 8   | Une action interdite n'est ni proposée ni possible                                        | réussi |
| 9   | Un refus avec remarque revient à l'agent                                                  | réussi |
| 10  | Une question attend la réponse, puis le travail reprend avec elle                         | réussi |
| 11  | Une attribution peut être tenue par une personne, ou son remplaçant                       | réussi |
| 12  | La limite d'abonnement fait attendre sans perdre un essai                                 | réussi |
| 13  | Une machine muette perd son travail ; après trois fois, une personne est appelée          | réussi |
| 14  | Un dossier finit avec les attributions de son début                                       | réussi |
| 15  | Deux attributions qui se réveillent sans fin sont arrêtées                                | réussi |
| 16  | La clé d'un travail n'ouvre que lui, et se ferme avec lui                                 | réussi |

Pas encore fait : réveil par l'horloge, réveil par un changement dans la base, groupes d'agents qui
finissent par une décision.
