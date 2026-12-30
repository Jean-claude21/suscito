# Plan · 051-relay-and-history

## Base (`packages/base`)

- `versions(tx, access, record)` : les états successifs, lus dans les changements (appliqués, annulés).
- `restore(tx, access, actor, record, change)` : un `record.update` ordinaire, avec les valeurs d'alors ;
  il passe par `write`, donc par les règles, les liens et le figé. `via: back`.
- `takeBack(tx, access, by, ids, { dry })` : chaque changement, du plus récent au plus ancien, dans son
  propre point de retour. Entier si possible ; sinon les champs que personne n'a touchés. L'essai fait
  exactement la même chose, puis défait tout, sans prévenir personne.
- `history` : ordre par heure puis identifiant, filtres par auteur et par période.

## Travail (`packages/work`)

- `requests.stands_for` : pour qui une demande est posée à quelqu'un d'autre. La demande dit aussi à qui
  la remplace de la lire (règle de ligne).
- `handOver(tx, from, to)` et `handBack(tx, person)`.

## Application

- `features/absences` : table `absences`, commencer, finir, lire au retour. Une seule alarme, avec les autres.
- `features/history` : table `journal` pour les réglages ; un seul endroit dit ce qui est suivi ; la page
  réunit changements, envois, décisions et réglages, chacun lu par sa propre règle de droits.
- `goals/sight.ts` : qui remplace un responsable dirige pendant ce temps.

## Écran

- `features/absences` (réglage, carte du retour, groupe « À la place de »), `features/history` (page, retour
  sur un agent), `features/base/versions.tsx`. « Historique » entre dans Entreprise ; « Journal » quitte
  Administration, dont il disait moins.
