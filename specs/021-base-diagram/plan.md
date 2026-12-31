# Plan : 021-base-diagram

**Question de la personne** : « qu'est-ce que je garde, et comment tout cela se tient ? »

- `apps/web/src/diagram/models.ts` : calcul pur (places et traits), essayé seul.
- `apps/web/src/screens/base-diagram.tsx` : l'écran, sur `/c/:company/base/diagram`.
- L'écran Base gagne le choix « Fiches / Diagramme ». Aucun changement côté serveur : les modèles et la
  ligne directe existent déjà.

**Calcul.** Un modèle est placé à gauche de ceux qu'il cite. Entre deux colonnes voisines, le trait passe dans
l'espace qui les sépare. Plus loin, il passe sous les colonnes. Les modèles sans lien vont à part, dessous.

**Lecture.** Une boîte montre huit champs au plus, les liens d'abord après le titre. Le panneau dit le reste.
