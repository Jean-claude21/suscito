# 001 — Base

Critères écrits avant les essais ; preuve : `packages/base/*.test.ts`, sur une vraie base Postgres.

| N°  | Critère                                                                       | État   |
| --- | ----------------------------------------------------------------------------- | ------ |
| 1   | Une écriture passe entière ou pas du tout                                     | réussi |
| 2   | Un espace ne lit ni n'écrit chez un autre                                     | réussi |
| 3   | Une proposition n'écrit rien, puis s'applique telle que montrée               | réussi |
| 4   | Seule une personne décide et confirme                                         | réussi |
| 5   | Un agent ne remplace pas ce qu'une personne a dit                             | réussi |
| 6   | Une annulation rend l'état d'avant, et refuse si quelque chose a suivi        | réussi |
| 7   | La même clé n'écrit qu'une fois, même quatre fois au même moment              | réussi |
| 8   | Un champ caché n'apparaît ni en lecture, filtre, tri, recherche ou historique | réussi |
| 9   | Un champ retiré puis remis retrouve ses valeurs                               | réussi |
| 10  | Les pages ne perdent ni ne répètent personne, valeurs vides comprises         | réussi |
| 11  | 20 000 fiches : une page triée et une recherche en moins de 2 secondes        | réussi |
| 12  | Un export n'exécute rien dans un tableur                                      | réussi |
