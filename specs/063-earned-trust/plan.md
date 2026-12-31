# Plan · 063-earned-trust

- `packages/work/trust.ts` : le compte, la proposition, l'accord, le retour. `went.ts` : ce qu'une personne a
  regardé et corrigé, la même mesure que pour une compétence (062).
- `packages/work/passes.ts` : un travail ouvert saute la relecture, et écrit au lieu de proposer. Les limites
  de l'équipe, de la personne et de la table passent toujours après. La fin d'un travail est à part, dans
  `ending.ts`.
- `packages/work/migrations/0030_trusts.sql` : l'état de chaque attribution.
- `apps/server/src/features/trust` : les adresses et l'historique. `apps/web/src/features/trust` : la
  demande, et l'état sur la page du travail.
- Preuves : `packages/work/trust.test.ts`, `apps/server/test/trust.test.ts`, `apps/web/e2e/trust.test.ts`,
  puis l'entreprise de démonstration.
