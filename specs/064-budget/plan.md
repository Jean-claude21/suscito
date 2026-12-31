# Plan · 064-budget

- `packages/work/migrations/0031_caps.sql` : les plafonds, et la règle elle-même, écrite une fois dans la base :
  prendre un travail, réveiller une machine et dire qui attend la lisent au même endroit.
- `packages/work/caps.ts` : fixer, compter, prévenir une fois.
- `apps/server/src/features/caps`, `apps/web/src/features/caps` : l'administration et la page du jour.
- `apps/web/src/features/goals` : ce que les agents ont fait, à côté de l'objectif.
- Preuves : `packages/work/caps.test.ts`, `apps/server/test/caps.test.ts`, `apps/web/e2e/caps.test.ts`.
