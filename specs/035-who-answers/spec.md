# 035 · Qui répond

Dans une discussion à plusieurs, un message réveille un seul agent : celui qu'on nomme, sinon celui qui a reçu de
quoi répondre. Suscito dit toujours pourquoi c'est lui.

## Pourquoi

| La question                                     | Avant                                                           | Après                                                                  |
| ----------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------- |
| « Combien coûte une table en noyer ? »          | Tous les agents se réveillent, lisent, et la plupart se taisent | Un seul se réveille : celui dont c'est le rôle                         |
| « @Basile, tu peux regarder ? »                 | Basile répond, les autres se réveillent aussi                   | Basile seul                                                            |
| « Pourquoi est-ce lui qui répond ? »            | Rien                                                            | « A répondu grâce à son attribution « Préparer un devis » »            |
| « Bien reçu, à demain ! » entre deux personnes  | Tous les agents se réveillent pour rien                         | Personne n'est réveillé                                                |
| Personne ici ne sait, mais une autre équipe oui | Un agent du groupe improvise, ou tous se taisent                | Suscito montre qui sait ailleurs, et une personne choisit de l'appeler |

## L'ordre des règles

La première qui convient décide.

| N°  | Situation                                                      | Qui répond                                                                                  |
| --- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1   | Seul avec un agent                                             | Lui, toujours                                                                               |
| 2   | Le message dit `@équipe`                                       | Tous les agents de la discussion                                                            |
| 3   | Le message nomme quelqu'un                                     | Les agents nommés, eux seuls. Une personne nommée est prévenue ; aucun agent n'est réveillé |
| 4   | La discussion est réglée sur « Personne, sauf si on le nomme » | Personne                                                                                    |
| 5   | Ce n'est pas une demande faite à un agent                      | Personne                                                                                    |
| 6   | Un agent a reçu de quoi répondre                               | Lui                                                                                         |
| 7   | Plusieurs conviennent autant                                   | Une personne choisit, en un geste                                                           |
| 8   | Seul un agent d'ailleurs convient                              | Une personne choisit de l'appeler, ou de laisser l'agent du groupe répondre                 |
| 9   | Personne n'a reçu de quoi répondre                             | L'agent du groupe, qui dit ce qu'il sait et ne devine pas le reste                          |

« De quoi répondre » : son rôle, ses rôles d'équipe et de projet, ses attributions, ses compétences, ce qu'il a
appris. Le message est compris par le sens, avec ce qui vient d'être dit : « et en chêne ? » suit la réponse d'avant.

L'agent du groupe se choisit dans les détails de la discussion. Sans choix, c'est le responsable de l'équipe s'il
est un agent, sinon le premier agent entré.

## Ce que l'on voit

| Moment                  | Ce qui est montré                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| En écrivant             | Sous le champ : qui répondra. Un nom donné : « Basile seul répondra ». Sinon : « L'agent qui sait répond » |
| Juste après l'envoi     | « Suscito cherche qui peut répondre »                                                                      |
| Un agent répond         | Au-dessus de sa réponse : « A répondu grâce à son rôle « Devis » », ou « Répond comme agent du groupe »    |
| Il faut choisir         | Sous le message : les agents possibles, chacun avec sa raison                                              |
| Personne n'est réveillé | Sous mon dernier message : « Aucun agent réveillé. @ pour en appeler un »                                  |
| Dans les détails        | L'agent du groupe, et ce que chacun peut répondre                                                          |

## Règles

| Situation                                                 | Ce qui se passe                                                                      |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Le choix ne vient pas à temps, ou le service manque       | L'agent du groupe lit le message, et peut se taire. Rien ne reste sans suite         |
| Le serveur s'arrête pendant la lecture                    | Au redémarrage, l'agent du groupe prend le message                                   |
| Un agent appelé d'ailleurs                                | Il répond ici sans devenir membre                                                    |
| La discussion porte sur une fiche que l'agent ne voit pas | Il n'est jamais proposé ni appelé                                                    |
| Un présent n'a pas le droit de voir ce qui répond         | La réponse va en privé à qui a demandé (032)                                         |
| Un agent en nomme un autre                                | Comme avant : lui seul est appelé, et pas sans fin                                   |
| Une raison montrée                                        | Elle cite toujours ce qui a été vraiment donné à l'agent, jamais une phrase inventée |
| Entre personnes seulement, ou à deux                      | Rien n'est lu par le service                                                         |

## Seuil

Cinquante vraies questions, en français et en anglais, dans deux entreprises de métiers différents
([questions.json](questions.json)), écrites avant le code : **45 bonnes au moins**. Une question est réussie quand
c'est la bonne règle qui décide, avec le bon agent. On mesure aussi la durée et le coût d'une lecture.

## Critères

1. Un agent nommé est le seul réveillé ; une personne nommée est prévenue et aucun agent n'est réveillé ;
   `@équipe` les réveille tous.
2. Sans nom, un seul agent est réveillé, et la raison cite ce qu'il a reçu.
3. Un message entre personnes ne réveille personne, et on le voit.
4. Plusieurs conviennent : une personne choisit, une seule fois ; le choix se voit chez tous sans recharger.
5. Un agent d'une autre équipe est proposé, appelé d'un geste, répond, et ne devient pas membre.
6. Personne ne sait : l'agent du groupe répond, on lit que c'est à ce titre, et il l'apprend dans ses consignes.
7. L'agent du groupe se choisit, « personne » aussi ; un choix d'avant la mise à jour est gardé.
8. Le service en panne, lent ou absent : l'agent du groupe lit, rien ne reste en attente, même après un arrêt.
9. Un agent qui ne voit pas la fiche n'est ni proposé ni appelé ; une réponse que quelqu'un ne doit pas voir va
   en privé.
10. 45 questions sur 50 au moins ; la moitié des lectures sous une seconde, neuf sur dix sous deux.
11. Français, anglais, clair, sombre, ordinateur, téléphone : captures relues.
12. La page de confidentialité dit quel service lit ces messages, et quand.
