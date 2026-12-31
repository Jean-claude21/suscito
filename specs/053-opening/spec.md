# 053-opening · Ouvrir

## Le besoin

Suscito marche sur une adresse d'essai. Avant que d'autres y mettent leur entreprise, il faut que ce qui
les protège soit vérifié, que leurs données puissent être rendues, retirées et retrouvées, et que la
production soit à part.

## Critères

Chacun est « réussi » ou « échoué ».

### Ce qui protège

1. Aucune faille connue, grave ou critique, dans ce qui est servi ; la CI refuse d'en laisser entrer une.
2. Toute réponse demande la connexion chiffrée, interdit le cadre d'un autre site, et ne laisse au
   navigateur que le micro. Une page ne charge rien d'ailleurs.
3. Une adresse répond de la même façon à qui demande seulement si elle existe.
4. Un e-mail reçu très long ou très imbriqué ne bloque pas le serveur.
5. Une personne d'une autre entreprise ne trouve rien, par aucune adresse de l'API.

### Rendre et retirer

6. Qui administre une entreprise peut la supprimer, après avoir écrit son nom : fiches, fichiers, agents,
   messages, réglages. Il n'en reste rien dans la base, et les adresses reliées cessent de recevoir.
7. Une personne peut supprimer son compte. Si elle est seule à administrer une entreprise, on lui dit
   laquelle et quoi faire. Ce qu'elle a écrit ailleurs reste, sans son adresse.
8. La page de confidentialité dit ce que fait vraiment le produit, en français et en anglais.

### Retrouver

9. Une copie de la base se fait chaque nuit, chiffrée, hors de la base.
10. Une copie a été remise dans une base vide : mêmes comptes de lignes, et l'application démarre dessus.
11. Toutes les migrations passent sur une copie avant de passer en production.

### Ouvrir

12. La production a sa propre base, ses propres clés et son adresse ; l'essai ne partage rien avec elle.
13. Les pages légales, la connexion, l'inscription et les e-mails existent dans les deux langues ;
    conditions acceptées, mot de passe saisi deux fois, montré ou caché, oublié.
14. La base dort quand personne ne travaille, et la consommation d'un mois reste dans le quota.
15. Les documents de vente (taux, mentions, numérotation) ont été relus par un comptable avant que la
    production s'ouvre à d'autres.
