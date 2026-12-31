# 059-invoices · Des factures qu'un comptable peut relire

## Le besoin

Une facture dit la taxe en une seule somme, même quand il y a plusieurs taux. Une facture de solde ne dit
pas ce qui a déjà été facturé. Une facture partie par erreur s'annule sans que rien ne la compense. Et deux
factures du même devis portent le même nom : rien ne les distingue quand on en cite une.

Le moteur ne connaît ni taxe ni facture. Ce qui manque est ajouté pour toutes les tables ; l'application
« Ventes » s'en sert.

## Critères

Chacun est « réussi » ou « échoué ».

1. Une facture à plusieurs taux dit, pour chaque taux, le montant hors taxe et la taxe. Leur somme est
   égale au total au centime, même pour une part (acompte, solde).
2. Des lignes regroupées se règlent sans code dans n'importe quelle table, et se tiennent à jour seules ;
   personne n'y écrit, ni un agent.
3. Une facture de solde rappelle celles d'avant : numéro, part, date, total. La première ne rappelle rien.
   Le rappel se règle pour tout document.
4. Une facture partie puis annulée garde son numéro et sa date, et fait naître un avoir du reste. Une
   facture annulée avant de partir n'en fait pas.
5. Un avoir peut ne couvrir qu'une partie. Le reste à payer baisse quand l'avoir part, pas avant.
6. Un avoir a sa propre suite de numéros, son document, et nomme la facture par son numéro. Parti, il ne
   change plus.
7. Une fiche numérotée citée par une autre est dite par son numéro, puis son nom : à l'écran, dans un
   document, dans un choix. On la trouve aussi par son numéro.
8. Français et anglais, clair et sombre, ordinateur, tablette et téléphone.

## Ce qui n'est pas fait

- Une application « Ventes » déjà installée garde ses champs : les nouveaux viennent avec une nouvelle
  installation, ou s'ajoutent à la main.
- Une facture déjà payée puis annulée : l'avoir est fait, le remboursement se note à la main.
- Le format électronique imposé dans certains pays (Factur-X, UBL).
