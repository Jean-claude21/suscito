# 047 · L'agent là où l'on travaille

## Le besoin

Pour demander quelque chose à l'agent d'une application, il faut quitter la page, ouvrir sa conversation, puis décrire ce que
l'on regardait : « dans les factures, celles en retard, la deuxième… ». Et l'on réécrit chaque semaine la même demande. Il faut
que l'agent soit à côté de la page, qu'il sache ce que l'on a sous les yeux, et que les demandes de tous les jours tiennent en
un geste.

## Ce que l'on obtient

1. **L'agent à côté de la page** : « Demander à X » ouvre une conversation à droite, sans quitter la page. Au téléphone, elle
   prend l'écran et un geste ramène à la page. C'est une vraie conversation : on la retrouve dans Discussions.
2. **Il sait où l'on est** : la page, ses filtres ou la fiche ouverte partent avec le message, et cela se voit.
3. **Montrer du doigt** : « Montrer un élément », puis on touche un chiffre, une ligne, une fiche, un champ. Ce que l'on montre
   s'affiche au-dessus de ce que l'on écrit, avec deux questions toutes prêtes.
4. **Des tâches prêtes sur une table** : un nom, ce qu'on demande, à quel agent, et si l'on veut compléter avant l'envoi. Elles
   sont derrière le visage de l'agent sur chaque bloc, et dans la conversation à côté d'une page.
5. **Qui administre les change** sur place : ajouter, nommer, écrire, choisir l'agent, retirer.

## Les règles

- Ce que l'on montre est une adresse, jamais une copie : l'agent lit la donnée lui-même, au moment de répondre, avec ses droits
  et ceux de la personne. Le serveur refuse que l'on montre ce que l'on ne voit pas.
- « Moi », dans un filtre que l'on montre, reste la personne, pas l'agent.
- Une tâche prête commence une conversation neuve : elle ne traîne pas la précédente.
- Une tâche écrit au nom de la personne qui la touche. Ses droits et ceux de l'agent ne changent pas ; ce qui demande un accord
  le demande encore.
- On ne propose pas une tâche à un agent qui ne voit pas la table.
- Les tâches voyagent avec le fichier de l'application, et les applications prêtes en ont.
- Pendant que l'on montre, rien ne s'ouvre et rien ne change ; Échap arrête.
- Aucun mot d'un métier dans le code.

## Ce qui n'en fait pas partie

Un agent qui change l'écran à la place de la personne ; montrer une image ou un point précis dans un document ; des tâches à
heure fixe (elles existent : ce sont les attributions).

## Réussi quand

1. « Demander à X » ouvre la conversation à côté ; on change de page dans l'application, elle reste ; on la retrouve dans
   Discussions.
2. Un message écrit à côté d'une page filtrée dit au serveur la table et les filtres montrés ; l'agent reçoit de quoi lire
   exactement les mêmes fiches.
3. On montre un bloc d'un tableau, une ligne d'une liste, une carte, un champ d'une fiche : son nom s'affiche au-dessus de
   l'écriture, part avec le message et s'y lit ensuite.
4. Pendant que l'on montre, toucher une ligne ne l'ouvre pas ; Échap arrête ; le clavier seul suffit.
5. Une tâche prête part en un geste depuis un bloc, avec ce bloc ; une tâche à compléter se place dans l'écriture sans partir.
6. Montrer une fiche ou un champ que l'on ne voit pas est refusé ; une table fermée n'offre aucune de ses tâches.
7. « Moi » dans un filtre montré désigne la personne chez l'agent.
8. Qui administre change les tâches ; les autres ne voient pas ce geste et le serveur refuse ; un agent qui ne voit pas la table
   est refusé avec sa raison.
9. Les tâches suivent l'application dans son fichier, installée ailleurs ; les applications prêtes en montrent.
10. Dans l'application seule dans un onglet, tout marche sans en sortir.
11. Français, anglais, clair, sombre, 1360, 1024 et 390 : captures relues, rien de coupé, aucune erreur du navigateur.
