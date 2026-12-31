# Plan · 062-skills-that-learn

- `packages/work/skill-versions.ts` : les versions, et les petits changements d'un texte.
- `packages/work/corrections.ts` : ce qu'un agent a écrit dans une fiche pendant un travail, et ce qu'une
  personne en a changé, dans la fiche ou dans une demande.
- `packages/work/learning.ts` : le rappel de l'agent, sa proposition, la décision, et ce que valent les
  travaux qui ont suivi une compétence.
- `packages/work/change-trials.ts` : l'essai d'un changement sur d'anciens travaux. Il s'appuie sur les essais
  à blanc ; les fiches y sont remises comme elles étaient avant le travail.
- `apps/server/src/features/skills/changes.ts` : une proposition, telle que son lecteur a le droit de la lire.
- `apps/web/src/features/skills` : la proposition, l'essai, les versions, la fiabilité.
- Un dossier se tient par un verrou qui laisse écrire autour de lui : une personne corrige une fiche pendant
  que l'agent y travaille encore, et aucun n'attend l'autre.
- Preuves : `packages/work/learning.test.ts`, `apps/server/test/learning.test.ts`,
  `apps/web/e2e/learning.test.ts`, puis l'entreprise de démonstration.
