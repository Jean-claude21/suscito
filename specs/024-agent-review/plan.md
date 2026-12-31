# Plan

- `packages/agents/pass.ts` : demande au programme sa consommation (`tokenUsage`, protocole ACP), et
  l'additionne ; à défaut, celle que donne la réponse finale. Rien sinon.
- `apps/machine` : le programme et la consommation partent avec la fin du passage.
- `packages/work/migrations/0012_passes.sql` : une ligne par passage, reprise des anciens passages.
- `packages/work/review.ts` : `kept` (écrit une fin), `review` (lit une période).
- `GET /v1/c/:company/review?days=&zone=&agent=`.
- Web : `features/review` (les trois chiffres, le bilan, la comparaison), avec `Chart` de `displays`.
