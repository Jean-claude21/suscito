# Plan · 049-making-and-publishing

- **Table invitée** : `guest: true` sur un modèle du fichier (`AppFile`). `readApp` refuse une page, une vue, un tableau, un document,
  une tâche ou un droit qui s'y appuie.
- **Sans elle** : `without(file, guests)` dans `apps/guests.ts` retire la table, les liens et champs réunis qui y mènent, ce qui
  lisait ces champs (départ, condition, règle, calcul, vue), et les étapes qui en partent, y écrivent ou les lisent, puis celles qui
  attendaient leur résultat.
- **Installer** : une table invitée se relie par `reused` ; non choisie, elle est retirée avant tout le reste. `look` dit `guest` et ce
  qui convient ; l'écran choisit d'avance.
- **Exporter** : en partant d'une application, ce qu'une autre application a installé est invité (tables) ou laissé (étapes, vues, pages).
- **Production** : `ready/making.ts` et ses textes ; les quantités sont des champs réunis (048), les propositions des étapes (058).
