# Plan

- `briefings.watch_at` : le prochain regard, posé par ce qui bouge, vide sinon. `definition.between` l'allume.
- `runs.watching` : le passage est un regard, pas le point. Même outil `what_changed`, autre consigne.
- `watchFor(tx, by)` est appelé là où un fait est publié dans un dossier et où la base change, dans la même
  transaction. Une seule écriture, qui ne touche que les points allumés sans regard prévu.
- `tidy` rend aussi les regards échus et la prochaine échéance.
- `judge` éteint après deux « pas utile » de suite sur des alertes et le dit dans la discussion.
- Écran : une case dans le réglage ; `last` porte l'alerte, marquée comme telle.
