# Plan

- `packages/work/migrations/0013_lessons.sql` : table `lessons`, une demande de plus (`lesson`).
- `packages/work/lessons.ts` : proposer, accepter, écrire, oublier, lire ; corrections récentes ; ce qui
  est dit à l'agent.
- Outil `propose_lesson`, une ligne dans ses règles, une partie de ce qu'on lui dit au départ.
- `answers.ts` : la demande suit le même chemin que les autres.
- `GET`, `POST /lessons`, `DELETE /lessons/:id`.
- Web : `features/memory` (la demande, la partie de la fiche d'un agent, la page Mémoire).
