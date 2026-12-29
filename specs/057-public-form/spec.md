# 057 · Un formulaire rempli sans compte

## Le besoin

Une entreprise reçoit des demandes, des inscriptions, des candidatures. Aujourd'hui, une page « formulaire » d'une application ne
sert qu'aux personnes de l'entreprise : pour les autres, il faut un e-mail que quelqu'un recopie. Il faut un lien que l'on donne
à n'importe qui, et que ce qui est répondu devienne une fiche, sans ouvrir l'entreprise au passage.

## Ce que l'on obtient

1. **Un lien public** sur toute page « formulaire » d'une application : on l'ouvre, on le ferme, on en donne un nouveau. L'ancien
   ne répond alors plus.
2. **On choisit ce que l'on demande** : les champs, leur nom et leur aide pour le dehors, ceux qui sont obligatoires, le titre,
   quelques lignes d'accueil, et ce que lit la personne une fois sa réponse envoyée.
3. **Une page simple** pour qui répond : au nom de l'entreprise, avec son logo si elle en a un, en français ou en anglais, au
   téléphone comme sur un ordinateur, sans compte.
4. **Chaque réponse est une fiche** de la table, qui dit d'où elle vient. Elle peut réveiller un agent comme toute autre fiche.
5. **L'entreprise sait ce qui est ouvert** : combien de réponses et quand, sur la page ; tous les formulaires ouverts dans
   Administration, avec les autres entrées.

## Les règles

- Ce qui arrive est une information, jamais un ordre : chaque valeur garde la mention « envoyé du dehors », l'agent la lit avec
  cette mention, et le dossier qui en naît est traité comme un message venu du dehors.
- Le formulaire ne montre rien de l'entreprise que son nom, son logo et ce qui a été écrit pour lui. Il ne propose ni une autre
  fiche, ni une personne, ni un champ calculé, ni l'étape où en est une fiche.
- Un champ dont la valeur doit être seule (un e-mail unique) n'est pas proposé : refuser un doublon dirait à un inconnu qui est
  déjà connu.
- On ne peut pas ouvrir un formulaire qui ne pourrait rien recevoir : s'il manque un champ que la table exige, il est nommé.
- Avant d'ouvrir, l'entreprise dit à quoi serviront les réponses et à quelle adresse la joindre. La personne qui répond le lit
  avant d'envoyer, avec le lien vers la confidentialité.
- Contre les abus : dix réponses par heure pour un visiteur et deux cents pour un formulaire, un piège pour les robots, une
  réponse envoyée trop vite n'est pas gardée. L'adresse du visiteur sert à compter en mémoire ; elle n'est ni écrite ni montrée.
- Envoyer deux fois la même réponse n'en garde qu'une.
- Aucun e-mail ne part vers une adresse écrite dans un formulaire : il servirait à écrire à n'importe qui.
- Seul qui administre ouvre, change et ferme. Aucun mot d'un métier dans le code.

## Ce qui n'en fait pas partie

Joindre un fichier (un inconnu écrirait dans le rangement de l'entreprise ; à voir avec un contrôle des fichiers) ; plusieurs
étapes ; un paiement ; poser le formulaire dans la page d'un autre site ; le voyage du lien avec le fichier de l'application :
installée ailleurs, elle n'ouvre rien toute seule.

## Réussi quand

1. Sur une page « formulaire », qui administre choisit les champs, écrit les textes, ouvre, et copie un lien.
2. Sans compte, on ouvre ce lien, on remplit, on envoie, on lit le mot de fin ; la fiche est dans la table avec ses valeurs, ses
   valeurs de départ, et dit qu'elle vient du dehors.
3. Un champ non proposé, envoyé quand même, est refusé ; la réponse publique ne nomme aucun champ, aucune personne et aucune
   fiche que le formulaire ne montre pas.
4. Un formulaire incomplet pour la table ne s'ouvre pas et nomme ce qui manque ; si la table change ensuite, il se ferme de
   lui-même pour les visiteurs et le dit à qui administre.
5. Fermé, remplacé, sa page retirée ou son application retirée : le lien dit qu'il ne reçoit plus rien, sans dire de qui il était.
6. Un agent réveillé par la fiche reçoit la mention « du dehors », et la garde quand il relit la fiche.
7. Le même envoi répété fait une fiche ; un robot (piège rempli, envoi immédiat) n'en fait aucune ; au-delà des limites, on lit
   d'attendre.
8. Un membre qui n'administre pas ne peut ni l'ouvrir ni le changer.
9. La page dit à quoi servent les réponses, comment joindre l'entreprise, et mène à la confidentialité ; elle n'est pas proposée
   aux moteurs de recherche.
10. Administration montre les formulaires ouverts.
11. Français, anglais, clair, sombre, 1360, 1024 et 390, clavier seul : captures relues, rien de coupé, aucune erreur du
    navigateur.
