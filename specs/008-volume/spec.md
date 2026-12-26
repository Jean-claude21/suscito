# 008 · Vitesse et volume

## Le besoin

Une discussion n'est vivante que si la réponse commence vite. Aujourd'hui un agent répond en 35 à 54
secondes. Et rien ne dit encore ce que devient l'application quand trente messages arrivent.

## Ce que la mesure a montré (2026-12-26)

| Étape                                     | Durée mesurée       |
| ----------------------------------------- | ------------------- |
| Démarrer le programme, ouvrir une session | 2 à 4 s             |
| Premier mot du modèle, à chaque échange   | 2 à 5 s, parfois 20 |
| Un outil de Suscito                       | moins de 0,5 s      |

Un agent faisait quatre lectures avant de réfléchir à la question. Chaque lecture coûte un échange avec
le modèle : c'est là que part le temps.

## Ce que la personne obtient

1. L'agent commence avec la discussion et la liste de ce que l'entreprise garde déjà sous les yeux.
2. Le texte paraît pendant qu'il s'écrit.
3. Le programme est prêt d'avance quand on se parle, et disparaît quand on ne se parle plus.
4. La barre de gauche est rangée : se parler, travailler, savoir.

## Critères

1. En ligne, avec un vrai agent, sur dix questions courtes : la moitié au moins des réponses
   commencent à paraître en moins de 12 s et sont finies en moins de 20 s.
2. Le texte paraît au fur et à mesure, pour ceux qui voient la discussion et personne d'autre. Le message
   final prend sa place sans doublon. Rien n'est écrit dans la base pendant ce temps.
3. Un agent qui peut encore se taire ne montre rien avant d'avoir décidé.
4. Ce qui vient du dehors n'entre jamais dans la consigne : il reste lu par un outil, comme une donnée.
5. Un programme prêt d'avance ne sert qu'une fois, ne connaît rien d'un travail avant de le prendre, et
   s'arrête après dix minutes sans travail.
6. Trente messages reçus par la porte, avec un vrai agent : au moins 28 sont compris (fiche juste, résultat
   accepté), aucun traité deux fois, aucun e-mail parti sans accord, aucun perdu.
7. La barre est rangée en groupes ; chaque page reste à un geste, sur ordinateur et sur téléphone.
8. Les styles sont rangés par fonctionnalité, et la CI refuse un fichier de code trop long.

## Hors de cette spec

Garder la mémoire du programme d'un message à l'autre. Choisir un modèle plus rapide à la place de la
personne.
