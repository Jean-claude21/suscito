# Plan : 006-online

| Pièce       | Choix                                                                                          |
| ----------- | ---------------------------------------------------------------------------------------------- |
| Image       | Une seule, sans secret : adresses et clés arrivent au démarrage                                |
| Hébergement | L'hébergeur construit l'image depuis la branche `staging` du dépôt public                      |
| Base        | Un projet à part pour staging, un rôle qui ne contourne pas les règles de ligne                |
| Livraison   | Un appel signé de GitHub à l'hébergeur à chaque arrivée sur `staging` ; aucune clé chez GitHub |
| E-mail      | Une clé qui ne sait qu'envoyer, propre à Suscito                                               |

L'image contrôle elle-même sa santé avec Node : aucun paquet du système à télécharger. Les variables ne sont
données qu'au démarrage, jamais à la construction.

Les scripts qui créent tout cela restent hors du dépôt : ils parlent à des comptes privés.
