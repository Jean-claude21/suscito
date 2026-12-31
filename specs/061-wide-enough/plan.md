# Plan · 061-wide-enough

- `packages/work/closed.ts` : `within` retient d'un changement de fiche ce que le lecteur a le droit de
  savoir. Appelé par les trois chemins qui donnent ces faits.
- La mise en page suit la largeur qui reste à côté des barres (requêtes de conteneur), pas celle de la
  fenêtre. De 861 à 1100 px, le panneau d'une fiche passe par-dessus au lieu de l'écraser.
- Preuve : `apps/server/test/wakes.test.ts`, puis le balayage des largeurs sur le staging.
