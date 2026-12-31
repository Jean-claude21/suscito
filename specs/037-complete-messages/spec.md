# 037 · Messages complets

On joint une fiche, on met en forme, on corrige ou on retire ce que l'on a dit, et on arrête un agent.

## Pourquoi

| La question                              | Avant                               | Après                                                   |
| ---------------------------------------- | ----------------------------------- | ------------------------------------------------------- |
| « De quel devis parles-tu ? »            | On recopie un nom, l'agent cherche  | La fiche est jointe : on l'ouvre, l'agent sait laquelle |
| « Je me suis trompé de prix »            | Un second message, et le faux reste | On modifie ; « modifié » se lit à côté de l'heure       |
| « Ce message n'était pas pour ce canal » | Il y reste                          | On le supprime ; son texte et ses fichiers sont effacés |
| « Il part dans la mauvaise direction »   | On attend qu'il finisse             | On l'arrête ; ce qu'il avait écrit reste                |
| « Une liste, un mot important »          | Des tirets et des étoiles à l'écran | Une vraie liste, un vrai gras, pour les personnes aussi |
| « Renvoie-moi ce texte »                 | On sélectionne à la souris          | Copier, sur tout message                                |

Joindre un fichier par le bouton, en le glissant ou en le collant existe déjà et ne change pas.

## Ce que l'on fait

| Geste             | Où                                             | Ce qui se passe                                                                        |
| ----------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------- |
| Joindre une fiche | « + » de la zone d'écriture                    | On la cherche par son nom ; elle se pose au-dessus du texte, puis part avec le message |
| Mettre en forme   | En écrivant, ou Ctrl B et Ctrl I               | Listes, gras, italique, liens, tableaux, code                                          |
| Copier            | « ⋯ » d'un message                             | Le texte, tel qu'il a été écrit                                                        |
| Modifier          | « ⋯ » d'un de ses messages                     | Sur place ; Échap annule, Entrée enregistre                                            |
| Supprimer         | « ⋯ » d'un de ses messages, après confirmation | Le message disparaît ; s'il a un fil, « Message supprimé » garde la place des réponses |
| Arrêter           | À côté de « travaille »                        | L'agent s'arrête tout de suite ; qui l'a arrêté se lit                                 |

« + » réunit fichier, fiche et vote : une seule entrée au lieu de trois. « ⋯ » réunit copier, épingler, modifier et
supprimer ; réagir et répondre restent à un clic.

## Règles

| Situation                                            | Ce qui se passe                                                                                               |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| La fiche jointe n'est pas ouverte à un présent       | Il lit « Fiche réservée ou supprimée », jamais son nom ; un agent apprend seulement qu'il ne peut pas la lire |
| On joint une fiche que l'on ne voit pas              | Refusé                                                                                                        |
| On nomme quelqu'un en modifiant                      | S'il n'était pas nommé avant, il est appelé ; personne n'est appelé deux fois                                 |
| On modifie avant que l'agent commence                | Il lit le nouveau texte                                                                                       |
| On supprime avant que l'agent commence               | Il n'est pas réveillé, sauf si un autre message l'attend                                                      |
| Un vote                                              | Ne se modifie pas ; il se supprime                                                                            |
| Le message d'un autre, ou d'un agent                 | Ni modifié ni supprimé, même par qui administre                                                               |
| Un canal archivé                                     | Rien ne se modifie ; supprimer le sien reste possible                                                         |
| On arrête un agent qui attend son ordinateur         | Il ne commencera pas                                                                                          |
| On arrête un agent pendant un geste vers l'extérieur | Ce qui est déjà parti est parti ; rien d'autre ne part                                                        |
| Un appel, un dossier                                 | Un appel se raccroche ; un dossier a ses propres gestes                                                       |

## Critères

1. Une fiche jointe se voit chez l'autre personne, s'ouvre, et l'agent reçoit son identifiant,
   puis la lit avec ses propres droits.
2. Qui n'a pas accès à la fiche ne lit pas son nom, à l'écran, par le serveur, ni par un agent.
3. Un message de personne s'affiche mis en forme ; les noms appelés ressortent ; rien d'écrit ne peut s'exécuter ;
   les retours à la ligne sont gardés.
4. Modifier : l'autre écran change sans recharger, « modifié » se voit, la recherche trouve le nouveau texte et plus
   l'ancien.
5. Nommer un agent en modifiant l'appelle, une seule fois.
6. Supprimer : le texte n'est plus dans la base de données, ni les fichiers du message ; avec un fil, la place reste ;
   l'épingle part ; l'agent qui n'avait pas commencé n'est pas réveillé.
7. Le serveur refuse de modifier ou de supprimer le message d'un autre.
8. Arrêter : le programme de l'agent s'arrête vraiment en moins de deux secondes, ce qu'il avait écrit reste avec
   « Arrêté par », il peut être rappelé aussitôt.
9. Copier un message, sur ordinateur et téléphone.
10. Tout se fait au clavier ; français, anglais, clair, sombre, ordinateur, tablette, téléphone : captures relues.
