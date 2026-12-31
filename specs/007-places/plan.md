# Plan : 007-places

## Mesuré avant d'écrire (2026-12-26)

Une vraie sandbox : prête en 1 à 2 s, outils installés en 8 s, endormie en 5 s, réveillée en 2,4 s. Un programme
laissé en fond est gelé puis reprend tout seul. La connexion d'un abonnement par lien et code y est possible.

## Pièces

| Pièce           | Choix                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------- |
| `packages/work` | Un agent porte un endroit et un programme, facultatifs ; prendre un travail se fait depuis un endroit      |
| Base            | Une machine a son identité, son nom et son genre ; plusieurs par personne                                  |
| `apps/machine`  | Livré en un seul fichier par le serveur ; voit qu'il a dormi à un trou dans le temps, et rouvre la ligne   |
| Connexion       | Le serveur demande, le programme la lance et rend le lien et le code ; même chemin pour les trois endroits |
| Sandbox         | Un module à part, derrière un contrat court : créer, réveiller, endormir, lancer, effacer                  |
| Réveil          | Un travail prêt sans machine présente réveille la sandbox ; plus rien à faire, elle se rendort             |

## Écrans

| Écran      | Question de la personne         | Ce que l'écran répond                                                                   |
| ---------- | ------------------------------- | --------------------------------------------------------------------------------------- |
| Connexions | Mes agents peuvent-ils penser ? | Une ligne par machine : nom, état, abonnements dans l'ordre. En ajouter une, la retirer |
| Ajouter    | Que dois-je faire ?             | Deux choix : une sandbox fournie, ou ma machine (ordinateur, serveur) avec une commande |
| Connecter  | Où vais-je, avec quel code ?    | Le lien, le code à copier, puis « connecté » sans rien recharger                        |
| Agent      | Où pense-t-il ?                 | « N'importe laquelle de mes machines » par défaut, ou une machine et un abonnement      |
