# 015 · Les réveils

## Le besoin

Aujourd'hui, seuls un message ou un résultat réveillent un agent. Une entreprise a deux autres raisons de
travailler : quelque chose a changé dans la base, ou l'heure est venue. Et un agent qui a écrit à un client
ne sait pas attendre trois jours pour le relancer.

## Un seul système

Un réveil dit **quand**, jamais qui. Il sert à trois choses : démarrer une attribution, reprendre un agent
qui attend, prévenir une personne.

| Quand                         | Exemple                                              |
| ----------------------------- | ---------------------------------------------------- |
| Un message ou un résultat     | Une demande est comprise (existe déjà)               |
| Une fiche est créée ou change | L'étape d'un contenu devient « Relecture »           |
| Une heure                     | Chaque lundi à 9 h, ou le premier du mois            |
| Un délai choisi par l'agent   | « Je reviens dans trois jours s'il n'a pas répondu » |

## Ce que la personne obtient

1. Dans une attribution, « Ce qui la réveille » propose aussi une fiche qui change et une heure.
2. Chaque réveil de ce genre ouvre son propre dossier : on y lit ce qui a changé, qui a travaillé, ce qui a
   été rendu.
3. « Rappelle-moi jeudi à 9 h de rappeler Paul » marche dans une discussion. La personne voit le retour prévu,
   peut l'annuler, et reçoit un e-mail si elle n'est pas là.
4. « Lancer maintenant » essaie une attribution réglée sur une heure, sans l'attendre.

## Règles

- Une heure est toujours pile et au plus une fois par heure. Rien n'interroge la base : une seule minuterie,
  réglée sur la prochaine échéance.
- Le serveur était arrêté à l'heure dite : l'attribution part une fois à son retour, pas une fois par
  échéance manquée.
- Une heure est celle du lieu de la personne qui l'a réglée, été comme hiver.
- Une fiche qui change à nouveau remplace le travail en cours sur l'ancienne version.
- Un agent ne se réveille jamais lui-même par ce qu'il écrit dans la base ; deux agents qui se réveillent sans
  fin s'arrêtent, et une personne regarde.
- Un import, ou plus de vingt fiches d'un coup, ne réveille personne.
- Un message ou un résultat arrivé avant l'échéance rend le retour inutile : il tombe, sauf dans une
  discussion, où un rappel reste un rappel.

## Critères

1. Une fiche créée, ou un champ qui prend la valeur choisie, ouvre un dossier et réveille le bon titulaire, une
   seule fois. Une autre valeur, un autre champ, un autre modèle : rien.
2. La même fiche change encore : même dossier, l'ancien travail est retiré, le nouveau part.
3. Une attribution à l'heure part à l'heure pile du lieu choisi, y compris au changement d'heure et le 31 d'un
   mois de 30 jours. Le serveur arrêté trois échéances : un seul départ.
4. Un agent s'arrête, revient au moment choisi avec sa raison, et rend son résultat. Une réponse arrivée avant :
   le retour tombe et l'agent repart de la réponse.
5. Dans une discussion, un rappel est vu, s'annule, arrive ; la personne absente reçoit un e-mail.
6. Un agent qui change la fiche qui le réveille ne tourne pas ; deux agents non plus, au-delà de trois tours.
7. Un import et une écriture de plus de vingt fiches ne réveillent personne.
8. L'écran règle les trois genres de réveil et le schéma les montre. Clavier, français et anglais, clair et
   sombre, 1360, 1024 et 390 px, sans débordement ni erreur.
9. En ligne, avec un vrai agent : une fiche qui change, une heure et un rappel demandé avec des mots
   ordinaires fonctionnent chacun de bout en bout.
