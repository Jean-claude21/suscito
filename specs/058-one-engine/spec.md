# 058 · Un seul moteur

## Le besoin

Ce qui se suit dans une entreprise passe par des mains différentes : une fiche se crée toute seule, un agent rédige, une personne
accorde, une relance part trois jours plus tard. Aujourd'hui, une attribution est tenue par un agent ou par une personne ; ce qui
est automatique n'a pas de place, rien n'attend, et deux suites différentes d'un même résultat ne se disent pas. Sans cela,
chaque application devrait apporter ses propres enchaînements.

## Ce que l'on obtient

1. **Une étape automatique** : une attribution tenue par « Automatique ». Elle crée une fiche d'une table, ou change la fiche
   dont il est question, ou celle vers laquelle elle mène.
2. **D'où vient chaque valeur** : lue sur la fiche de départ, ou sur ce vers quoi un lien mène ; prise dans un résultat ;
   écrite d'avance ; le jour même, ou tant de jours après ; ou un lien vers la fiche de départ. Des lignes se recopient en
   gardant les colonnes de même nom.
3. **Une fiche par ligne** : une étape peut créer une fiche pour chaque ligne qui remplit une condition.
4. **Demander avant** : une personne voit ce qui serait fait, le corrige, l'accepte ou non.
5. **Seulement si** : une étape réveillée par un résultat ne part que si ce résultat remplit des conditions. Deux étapes sur le
   même résultat, avec des conditions contraires, font deux chemins.
6. **Attendre** : tant d'heures ou de jours après, ou avant et après une date de la fiche. Quand le moment vient, on regarde
   d'abord si c'est encore vrai.
7. **Un seul dessin** : les étapes automatiques, celles des agents et celles des personnes, avec leurs conditions, leurs attentes
   et les tables par lesquelles l'une réveille l'autre.
8. **Sur une fiche** : ce qui est demandé à son sujet, ce qui est prévu et quand, et ce qui en est né.

## Les règles

- Le moteur ne connaît aucun métier : il connaît des tables, des champs, des résultats, des conditions et des délais.
- Une étape automatique a une personne qui en répond. Si elle ne passe pas, cette personne le lit, avec la raison, et peut
  reprendre ou laisser. Ce qui a réveillé l'étape reste fait : une étape qui échoue n'empêche jamais d'enregistrer.
- Une étape crée une seule fois pour une même fiche, sauf si l'on demande chaque fois. Si ce qu'elle a créé a été supprimé ou
  annulé, elle peut le refaire.
- Elle s'arrête quand elle tourne en rond, même en passant par d'autres étapes, et le dit une fois.
- Un import, et tout changement de plus de vingt fiches, ne réveille personne, comme avant.
- Ce qu'une étape écrit se lit dans l'historique sous son nom et s'annule comme tout autre changement.
- Si la fiche ne remplit plus la condition, ou n'existe plus, ce qui était prévu ne se fait pas. Une même échéance ne fait pas
  deux fois la même chose.
- Une attente tombe sur une heure pleine. Rien n'interroge la base en attendant : une seule alarme, à la prochaine échéance.
- Un essai ne garde rien : on voit ce qui serait créé ou changé, et une attente est notée sans attendre.
- Dans le fichier d'une application, une étape automatique voyage ; la personne qui en répond devient celle qui installe.
- Seul qui administre écrit une étape. Elle ne s'enregistre pas si un champ obligatoire de la table resterait vide.

## Ce qui n'en fait pas partie

Recalculer une valeur à partir d'autres fiches (048) ; attendre un nombre de jours ouvrés ; revenir en arrière tout seul quand ce
qui avait réveillé une étape est annulé ; une étape qui agit au dehors sans passer par les actions qui existent.

## Réussi quand

1. Une fiche qui prend une valeur en crée une autre dans une autre table, avec des valeurs lues, un lien, une date à tant de
   jours et des lignes recopiées. Recommencer n'en crée pas une deuxième ; si elle est supprimée, elle peut être refaite.
2. Une étape change la fiche de départ, ou celle vers laquelle elle mène, et réveille l'étape suivante.
3. Une fiche est créée par ligne qui remplit la condition, et aucune pour les autres.
4. Avec « demander avant », rien n'est écrit tant que la personne n'a pas accepté ; ce qu'elle corrige est ce qui est écrit ; si
   elle refuse, rien n'est créé et la suite ne part pas.
5. Deux étapes sur le même résultat, avec des conditions contraires : une seule part.
6. Une étape qui attend part à l'heure prévue ; si la condition n'est plus vraie, elle ne part pas ; une échéance déjà traitée ne
   repart pas parce que la fiche a changé ; une date changée déplace l'attente. On peut la faire partir tout de suite ou la retirer.
7. Une étape qui ne peut pas écrire ne bloque pas l'enregistrement, prévient la personne qui en répond avec la raison, et peut
   être reprise.
8. Deux étapes qui se réveillent l'une l'autre s'arrêtent, et une personne le lit une fois.
9. Un essai montre ce qui serait fait et ne laisse aucune fiche.
10. Une étape à laquelle il manque un champ obligatoire, ou qui lit un champ impossible, est refusée en le nommant.
11. Une application avec de telles étapes s'exporte, s'installe dans une autre entreprise et y fonctionne.
12. Le dessin montre les trois sortes d'étapes, leurs conditions et leurs attentes, et relie celles qui passent par une table.
13. Sur une fiche, on lit ce qui est demandé, ce qui est prévu et quand, et on y répond.
14. Les attributions d'avant fonctionnent sans changement ; toute la suite d'essais passe.
15. Français, anglais, clair, sombre, 1360, 1024 et 390, clavier seul : captures relues, rien de coupé, aucune erreur du
    navigateur.
