# Plan · 065-first-days

- `packages/work/first-skill.ts`, `migrations/0032_first_skill.sql` : une proposition peut porter une compétence qui
  n'existe pas encore. Elle garde son nom et son usage ; la compétence naît quand on accepte.
- `apps/server/src/features/company-models` : le fichier d'un modèle a des `skills`, que ses agents nomment.
- `apps/web/src/features/company-models/how.tsx` : comment ça marche.
- Preuves : `packages/work/first-skill.test.ts`, `apps/server/test/{learning,company-models}.test.ts`,
  `apps/web/e2e/{company-models,learning}.test.ts`.
