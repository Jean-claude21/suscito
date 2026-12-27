# 030 · La fiche complète

## Le besoin

Un modèle tient aujourd'hui des champs à plat. On y suit des clients, pas un devis : il manque les lignes et
leur total, un numéro, ce qui se reprend du client, et la certitude qu'un devis accepté ne bouge plus. Autour
de la fiche, rien ne permet de joindre un document, de voir ce qui s'y rattache ni d'en parler.

## Ce que la personne obtient

### La table

1. **Lignes et totaux** : un champ fait de lignes (article, quantité, prix), avec des colonnes calculées et
   additionnées. Un champ montant ou nombre peut se calculer : la somme d'une colonne, ou une opération entre
   champs (total, TVA, reste dû).
2. **Numéro automatique** : un préfixe, l'année si on veut, un compteur. `DEV-2026-0001`.
3. **Valeur de départ** : fixe, le jour même, soi-même, ou reprise d'une fiche liée (l'adresse du client, le
   prix de l'article).
4. **Sections**, et champs montrés seulement selon une réponse.
5. **Fiche figée** à partir d'une étape choisie, avec les champs qui restent ouverts (« reçu le »).

### La fiche

6. **Pièces jointes** : autant de fichiers qu'on veut, sans avoir prévu de champ.
7. **Fiches liées** : depuis un client, ses devis, ses commandes, et en créer un déjà rattaché.
8. **Discussion** : on parle de la fiche sur la fiche, entre collègues et avec les agents, en les nommant.

### Les blocs

Un bloc est une section toute prête, posée d'un geste puis modifiable : Coordonnées, Adresse, Suivi, Période,
Décision, Numéro, Lignes et total, Paiement. L'entreprise enregistre les siens depuis une section existante.
Un agent les pose aussi quand il propose un modèle.

## Règles

- Ce qui est calculé ou numéroté ne s'écrit jamais à la main, ni par une personne ni par un agent.
- Les calculs sont exacts, au centime. Une donnée qui manque ne donne pas de faux résultat. Deux devises ne
  s'additionnent pas.
- Une fiche faite avant un calcul le reçoit à sa prochaine modification ; l'écran le dit.
- Un numéro ne sert qu'une fois. Une proposition n'en prend pas : il est donné quand elle est acceptée.
- Une valeur reprise suit la fiche liée quand on change de fiche liée, sauf si quelqu'un l'a écrite. Elle ne
  bouge pas quand la fiche liée est modifiée : un devis garde l'adresse du jour.
- Un champ non montré garde sa valeur et n'est pas réclamé.
- Une fiche figée ne change plus que par son étape et ses champs ouverts, et ne se supprime pas. La rouvrir
  revient à une personne : un agent le propose. On peut y joindre un fichier, pas en retirer.
- Une formule changée ne modifie pas une fiche figée.
- Ce qu'un agent n'a pas le droit de voir ne se devine ni par un calcul, ni par une condition, ni par une
  valeur reprise, ni par les fiches liées, ni par la discussion.
- Une condition se lit : « Montré quand Type est Entreprise ». Aucun code.

## Hors du sujet

Imprimer ou envoyer en PDF, assigner, étiqueter, partager une fiche seule, réordonner les lignes à la souris.

## Les écrans

Qui s'en sert : **Awa**, qui dirige et façonne les modèles sur ordinateur ; **Marc**, qui prépare un devis chez
un client, au téléphone ; **Lina**, qui encaisse et cherche une réponse ; **un agent**, qui remplit et propose.

| Écran              | Question de la personne                        | Réponse                                                                            | À éviter                           |
| ------------------ | ---------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------- |
| Champs d'un modèle | Awa : comment faire un devis sans tout lire ?  | Les blocs d'abord ; les champs par section ; les réglages rares derrière un bouton | Dix options sur chaque champ       |
| Écrire une fiche   | Marc : que dois-je remplir ?                   | Sections, champs utiles seulement, valeurs déjà là, total qui suit la saisie       | Un tableau trop large au téléphone |
| La fiche           | Lina : où en est ce devis, puis-je y toucher ? | Numéro et étape en tête ; « Figée » dit pourquoi et comment rouvrir                | Un bouton « Modifier » qui échoue  |
| Autour de la fiche | Lina : quel est le bon de commande ?           | Pièces jointes et fiches liées sous les valeurs ; discussion et historique à côté  | Chercher dans une autre page       |
| Au téléphone       | Marc : et la discussion ?                      | Les mêmes parties, l'une après l'autre ; une ligne devient un petit bloc de champs | Défiler de côté pour lire un prix  |

## Critères

1. Un devis à trois lignes donne le bon montant par ligne, le bon total, la bonne TVA et le bon reste dû, au
   centime. Écrire un total à la main est refusé, avec une explication.
2. Deux devis créés en même temps ont deux numéros qui se suivent. Une proposition refusée ne laisse pas de
   trou. L'année recommence à un.
3. Choisir un client remplit l'adresse, choisir un article remplit le prix ; une adresse écrite à la main
   reste quand on change de client.
4. Un champ montré selon une réponse apparaît et disparaît ; il n'est réclamé que montré.
5. Un devis accepté refuse toute modification, d'une personne comme d'un agent, sauf son étape et ses champs
   ouverts ; il ne se supprime pas. Un agent qui veut le rouvrir attend une personne.
6. On joint plusieurs fichiers à une fiche ; ils se retrouvent dans « Fichiers » ; un agent en joint et les lit.
7. Un client montre ses devis, par un champ ou par une ligne ; en créer un depuis là le rattache.
8. On discute sur la fiche ; un agent nommé répond en connaissant la fiche ; un agent qui n'a pas droit au
   modèle n'en lit rien.
9. Chaque bloc prêt se pose dans un modèle vide ou plein, sans collision, et marche. Une section s'enregistre
   comme bloc et se repose dans un autre modèle.
10. Un champ caché à un agent ne se devine par aucun des ajouts, et son édition du modèle ne le défait pas.
11. Une application exportée puis installée garde lignes, calculs, numéros, conditions et fiche figée.
12. Clavier, français et anglais, clair et sombre, 1360, 1024 et 390 px, sans débordement.
13. En ligne : d'une phrase, un agent propose un modèle Devis avec ses lignes ; accepté, il le remplit et y
    joint un fichier ; le devis accepté se fige, et l'agent ne peut plus le changer.
