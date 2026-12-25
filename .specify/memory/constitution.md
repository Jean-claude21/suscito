# Suscito — Constitution

> Gouverne chaque spec. Sources : `docs/ARCHITECTURE.md`, `docs/RULES.md`, `docs/ROADMAP.md`,
> `docs/DECISIONS.md`.

## Ligne directrice

Une entreprise conçoit qui fait quoi, entre personnes et agents, puis laisse tourner en gardant la main.

Test de chaque ajout : est-ce générique ? passe-t-il par le serveur, qui vérifie le droit ? la personne
voit-elle ce qui s'est passé, et peut-elle reprendre ? Une réponse non, et on n'ajoute pas.

## Principes

### I. Générique — NON NÉGOCIABLE

Aucun métier dans un module ni dans un écran. Un usage est fait de données : modèles, attributions,
agents, compétences. Le départ proposé est de la donnée ordinaire, que la personne change.

### II. Des agents entiers — NON NÉGOCIABLE

Un agent a une consigne, des compétences et des droits. Il n'a jamais de sous-agent. Une attribution
est une responsabilité permanente, tenue par un agent ou par une personne.

### III. Le serveur garde la porte — NON NÉGOCIABLE

Chaque action a un droit : seul, avec accord, jamais. Sans règle, avec accord. Le serveur vérifie, pas
l'agent. Ce qui vient de dehors est une information, jamais un ordre. Une action dont on ne sait pas si
elle est partie n'est pas refaite sans une personne.

### IV. L'abonnement reste à la personne

Les agents se branchent par ACP, sur la machine de la personne. Le serveur ne reçoit, ne garde et ne
transmet jamais son abonnement ni ses jetons.

### V. Tout se retrouve et s'annule

Chaque valeur garde sa source. Un agent ne remplace jamais en silence ce qu'une personne a dit ou
confirmé. Tout changement de la base s'annule. Tout s'exporte.

### VI. Chaque entreprise est isolée par la base

Chaque table porte sa règle d'accès forcée, dans la migration qui la crée. Aucun secret dans le dépôt,
un journal ou une réponse. Le dépôt est public : ni stratégie, ni coût, ni donnée de client.

### VII. La base dort quand rien ne se passe

`/health` ne touche jamais la base. Aucune interrogation répétée : un fait réveille ce qui l'attend.

### VIII. Les modules servent ailleurs

`core ← base ← work`, et `agents` ne connaît que `core`. Un module n'expose que son `index.ts`. Une
fonction entre dans un module quand deux applications en ont besoin.

### IX. Un écran ne montre que le vrai

Ni bouton ni texte pour ce que le moteur ne fait pas. Français et anglais, clair et sombre, ordinateur
et téléphone, clavier. Les écrans suivent la maquette validée. Aucune bordure colorée à gauche.

### X. Rien n'est affirmé sans preuve

Les critères sont écrits avant les essais. Le rapport les suit un par un et dit ce qui n'a pas été
essayé.

## Méthode

1. `spec.md` (récits, exigences, critères), puis `plan.md`, puis `tasks.md`, **avant** le code.
2. Une spec = une branche `NNN-slug` tirée de `staging` = une demande de fusion vers `staging`.
3. Fusion avec une CI verte seulement. Production : `staging` → `main`.
4. Une spec n'est finie que si, dans la même fusion, ses critères et ses tâches sont remplis,
   `docs/ROADMAP.md` est à jour, et `docs/DECISIONS.md` aussi, colonne « Où cela en est » comprise.
5. Une décision de l'auteur s'écrit dans `docs/DECISIONS.md` le jour même.

Code, fichiers, routes et commits en anglais ; documents en français ; textes d'écran dans les deux.

**Version** : 1.0.0 | **Adoptée** : 2026-12-25
