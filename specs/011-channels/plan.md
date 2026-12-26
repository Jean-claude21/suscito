# Plan

- `work/clock.ts` : `Hours` et `isWithin`, à côté de `nextTime`.
- `features/notices` (serveur) : `news.ts` (ce qui se dit, sorti du moteur), `notices.ts` (où, quand, ce qui attend),
  `rooms.ts` (la forme que chaque messagerie comprend), `routes.ts`.
- `0009_notices.sql` : `notice_wishes` (choix, heures, salon scellé), `notices_held` (ce qui attend).
- Le réveil unique du moteur appelle `release()` et reçoit l'heure suivante.
- Écran : `features/devices` devient `features/notices` ; jours et heures dans `shared/time.tsx`, avec les départs.
