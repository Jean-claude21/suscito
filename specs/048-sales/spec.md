# 048 · Ventes

## Le besoin

Une entreprise vend : quelqu'un s'intéresse, on propose un prix, il accepte, on facture, il paie, parfois en plusieurs fois. Il faut
savoir où en est chaque affaire, ce qu'un client doit encore, et ne rien oublier. Tout cela doit être une application faite de
données, que l'on installe, que l'on change et que l'on emporte. Trois choses manquaient à la base pour cela ; elles sont
ajoutées pour toutes les tables, sans un mot de vente dans le moteur.

## Ce que l'on obtient

### Pour toutes les tables

1. **Un champ réuni depuis d'autres fiches** : la somme, ou le nombre, de ce que d'autres fiches qui mènent ici portent. On
   ajoute, on retire, avec des conditions. Le lien peut être un champ, ou une colonne de lignes. Exemple : payé = somme des
   paiements de cette facture.
2. **Une part d'un total** : dans des lignes, une colonne prend tant pour cent d'un montant de la fiche. Les parts tombent juste au
   centime près : leur somme est le montant.
3. **Une valeur qui remplace un calcul** : un champ calculé prend ce qu'un autre champ dit, quand il est rempli.
4. **Un numéro donné au bon moment** : un numéro qui n'est posé que lorsqu'il se montre. Un brouillon n'en prend pas.
5. **Les documents voyagent** : ce que contient le document d'une table part avec l'application.

### L'application « Ventes »

- **Clients, contacts, affaires, catalogue, devis, factures, paiements**, avec leurs pages.
- Une affaire arrive à l'étape Proposition : son devis est créé.
- Le devis a ses lignes, sa taxe, ses parts à payer. Envoyé, il ne change plus.
- Accepté : l'affaire est gagnée, et ses factures sont prêtes, une par part, ou une seule.
- Refusé : on demande pourquoi, et l'affaire est perdue avec cette raison.
- Une facture reçoit son numéro quand elle est envoyée. Payée en entier, elle le dit d'elle-même.
- Trois jours après l'échéance, s'il reste à payer, un agent prépare une relance. Une personne l'accepte.
- Sur un client : ce qu'il doit encore.

## Les règles

- Un champ réuni n'est écrit par personne. Il est tenu à jour dans la même écriture que ce dont il dépend : il est toujours exact.
- Il n'augmente pas la version de la fiche : celui qui la corrige au même moment n'est pas interrompu.
- Il réveille les étapes comme tout autre changement. Une fiche figée le reçoit quand même.
- Il ne peut pas dépendre de lui-même, même par d'autres tables. Un montant ne réunit que la même monnaie.
- Une table dont dépend un champ réuni ailleurs ne se supprime pas.
- Annuler un paiement remet le reste dû. Un paiement arrivé depuis n'empêche pas d'annuler une autre correction de la facture.
- Les parts se lisent avec leur total : à cent pour cent, la dernière prend ce qui reste. Des arrondis ne perdent jamais un centime.
- Les taux, les conditions et les textes des documents sont ceux que l'on règle : l'application n'affirme rien sur la loi d'un pays.

## Ce qui n'en fait pas partie

Envoyer une facture sans accord ; recevoir les réponses par courrier (050) ; encaisser en ligne ; la facture électronique d'un
pays ; la comptabilité. Les montants et la numérotation seront relus par un comptable avant la mise en production.

## Réussi quand

1. Un champ réuni additionne et retire, avec des conditions, par un champ ou par une colonne, et compte. Créer, corriger, déplacer
   vers une autre fiche, supprimer et annuler le tiennent juste.
2. Il se filtre, se trie, se résume et s'exporte ; un calcul le lit ; un champ réuni en lit un autre, à travers trois tables.
3. Dix paiements écrits au même moment sur la même facture donnent le bon reste.
4. Ajouté à une table déjà pleine, il est juste sur toutes ses fiches. Un cercle, un lien faux, une autre monnaie sont refusés en
   nommant le champ.
5. Une fiche figée le reçoit ; une étape qui l'attend part ; une correction en cours n'est pas interrompue.
6. Les parts de 100,00 en trois tombent à 33,33, 33,33 et 33,34 ; de même pour la taxe ; leur somme est le total.
7. Un calcul prend la valeur qui le remplace, et revient au calcul quand elle est vidée.
8. Un numéro n'est posé que lorsqu'il se montre ; deux envois au même moment ont deux numéros qui se suivent.
9. On règle ces champs à l'écran, sans code, et on lit d'où vient un champ réuni.
10. L'application s'installe en français et en anglais, avec ses documents ; elle s'exporte et se réinstalle ailleurs, entière.
11. Du début à la fin : affaire, devis, accord, deux factures (30 % et 70 %), paiement en deux fois, facture payée, client à zéro.
12. Refus : la raison est demandée, l'affaire est perdue avec elle.
13. Échéance passée de trois jours : la relance est préparée et attend l'accord ; payée entre-temps, rien ne part.
14. Le devis et la facture font un document juste : lignes, taxe, total, reste.
15. Rien dans `packages/` ne nomme un métier ; toute la suite d'essais passe.
16. Français, anglais, clair, sombre, 1360, 1024 et 390, clavier seul : captures relues, rien de coupé, aucune erreur du
    navigateur.
