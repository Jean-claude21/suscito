# 049 · Production et publication

## Le besoin

Une fois la vente faite, il faut faire : savoir quoi préparer, pour quand, par qui, et si l'on a de quoi. Puis le montrer. Ce qui
est vendu, ce qui est produit et ce qui est publié vivent dans des applications différentes : l'une doit pouvoir faire avancer
l'autre, sans qu'aucune ne dépende de l'autre pour fonctionner.

## Ce que l'on obtient

### Pour toutes les applications

1. **Une application s'appuie sur une autre** : son fichier peut nommer des tables qui ne sont pas à elle, des tables
   « invitées ». Si l'entreprise les a, l'application s'y relie ; sinon, elle s'installe sans, et ce qui en dépendait est laissé.
2. **La liaison est proposée** : en installant, on voit sur quelles tables déjà là elle s'appuiera, et on peut dire non.
3. **Une application se prend seule** : l'exporter ne prend pas les tables, les pages ni les étapes d'une autre ; celles dont elle
   a besoin deviennent des tables invitées.

### L'application « Production »

- **Commandes** : ce qu'il faut faire, pour qui, de quand à quand, par qui, et ce que cela consomme.
- **Planning** : les commandes dans le temps.
- **Articles** : ce que l'on a, ce qui est réservé par les commandes en cours, ce qui reste disponible, ce qui est attendu.
- **Achats** : ce qui est à commander, commandé, reçu.
- **Mouvements** : une perte, un inventaire, une entrée sans achat.
- Un article descend sous le minimum que l'on veut garder : un achat est proposé, de la bonne quantité.
- Un achat annulé arrête les propositions pour cet article, jusqu'à ce que l'on remette le réglage.
- Chaque lundi, un agent dit ce qui risque de ne pas être prêt.

### Entre les applications

- Avec « Ventes » : un devis accepté crée sa commande.
- Avec « Équipe contenus » : une commande livrée propose un contenu qui la montre ; une personne accepte ou non.

## Les règles

- Le stock n'est écrit par personne : entrées, moins sorties, moins ce que les commandes livrées ont consommé. Il est toujours juste.
- Une commande livrée est figée : ce qu'elle a consommé ne change plus. Une commande annulée ne réserve et ne consomme rien.
- Le manque se lit par article, pas par commande : l'application ne décide pas quelle commande passe avant l'autre.
- Un achat proposé est une fiche « À commander ». Rien n'est commandé au dehors.
- Une table invitée n'est jamais créée, jamais changée, et ne part pas quand on retire l'application.
- Le fichier d'une application ne donne ni page, ni document, ni droit sur une table invitée.

## Ce qui n'en fait pas partie

Plusieurs dépôts, lots et dates de péremption ; la capacité d'une équipe ou d'une machine ; le coût de revient ; commander chez un
fournisseur ; publier sur un réseau sans passer par une action qui existe ; relier après coup deux applications déjà installées.

## Réussi quand

1. Une application avec des tables invitées s'installe seule : rien de ces tables n'est créé, les liens, les champs réunis et les
   étapes qui en dépendaient sont laissés, le reste marche.
2. Installée à côté de l'autre, elle s'y relie : le lien mène à la table déjà là, l'étape part de l'une et écrit dans l'autre.
3. À l'installation, les tables déjà là qui conviennent sont choisies d'avance, et l'on peut refuser.
4. Un fichier où une table invitée a une page, un document ou un droit est refusé.
5. Retirer l'application laisse l'autre entière.
6. Exportée depuis une entreprise qui a les deux, elle ne prend rien de l'autre, et se relie de nouveau ailleurs.
7. Stock : une entrée, une sortie, un achat reçu, une commande prévue puis livrée, une commande annulée : en stock, réservé,
   disponible et attendu sont justes à chaque fois.
8. Sous le minimum, un seul achat est proposé, de la quantité qui manque ; en recevoir une partie en propose le reste.
9. Un achat annulé arrête les propositions ; remettre le réglage les reprend.
10. Un devis accepté crée la commande avec son client, une seule fois, et les factures sont créées aussi.
11. Une commande livrée propose un contenu ; refusé, rien n'est créé ; accepté, il est à l'état « Idée ».
12. L'agent du lundi reçoit de quoi répondre, et une personne le lit.
13. Rien dans `packages/` ne nomme un métier ; toute la suite d'essais passe.
14. Français, anglais, clair, sombre, 1360, 1024 et 390 : captures relues, rien de coupé, aucune erreur du navigateur.
