# Plan : 015-wakes

## `work`

- `wake` gagne `start`, facultatif : `{ on: 'record', model, change: 'created' | 'changed', field?, where }` ou
  `{ on: 'time', every: 'hour' | 'day' | 'week' | 'month', hour, days, zone }`. Une attribution a au moins un
  fait ou un départ. L'ancien format reste valable.
- `clock.ts` : `nextTime(time, after)`, sans base de données. Il calcule dans le fuseau par `Intl`.
- `starts.ts` : `recordsMoved(tx, change)` et `ring(tx, attribution)`. Les deux ouvrent ou retrouvent un dossier
  (`cases.about`), publient un fait (`record_moved`, `hour_came`) et réveillent cette seule attribution. `startNow`
  fait la même chose à la demande d'une personne.
- Table `alarms` : la prochaine heure de chaque attribution réglée ainsi. `tidy` rend celles qui sont dues ; sa
  prochaine échéance les compte.
- `later(tx, now, at, why)` : un passage prêt, avec `not_before`. Il vient après celui qui le demande, ou le
  remplace quand un résultat est attendu. Outil `come_back` ; `forget_return` l'annule.
- Signaux : `due` (une minuterie à poser) et `came_back` (un agent vient de tenir un rappel dans une discussion).

## `base`

- `matches(tx, access, record, where)` : cette fiche répond-elle à ces conditions, par le même SQL que les listes.

## Application

- `engine` : `onChange` de la base appelle `recordsMoved` ; la minuterie appelle `ring` ; un rappel prévient par
  e-mail qui n'est pas là.
- Attribution : un choix de réveil, puis ses réglages. Schéma, dossier et discussion les montrent.
