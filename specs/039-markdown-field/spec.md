# 039 · Un seul éditeur

Tous les longs textes s'écrivent mis en forme, avec les mêmes gestes, et se lisent comme on les a écrits.

## Pourquoi

| La question                                    | Avant                                                     | Après                                                    |
| ---------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------- |
| « J'écris une méthode en étapes »              | Une boîte de texte brut, il faut connaître les signes     | Une liste numérotée qui se voit et continue toute seule  |
| « Je colle une page de notre site »            | La mise en forme se perd                                  | Titres, listes, tableaux et liens restent                |
| « Mon message a trois points à lire »          | On tape des étoiles et on espère                          | On voit le message comme il sera lu                      |
| « Ce que j'ai écrit sur l'équipe est un pavé » | Les signes s'affichent tels quels sur la page de l'équipe | La page montre le texte mis en forme                     |
| « L'agent lit-il bien ce que je vois ? »       | Rien ne le dit                                            | Le texte gardé est du Markdown exact, visible en un clic |

## Où

| Texte                                                                                              | Écriture                        | Pourquoi                                                       |
| -------------------------------------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------- |
| Compétence, consigne d'un agent, attribution, raison d'être d'une équipe, d'un projet, rôle, point | Éditeur, barre visible          | Un agent les lit, une page les montre                          |
| Champ « texte long » d'une fiche                                                                   | Éditeur, barre visible          | Une fiche se lit mise en forme                                 |
| Message d'une discussion, d'un fil, message modifié                                                | Éditeur, barre au bouton « Aa » | On écrit d'abord, on met en forme parfois                      |
| Texte proposé par un agent dans une pièce                                                          | Éditeur, barre visible          | Il se relit et se corrige comme il sera lu                     |
| Réponse envoyée dehors (e-mail), motif d'un refus, mémoire en une phrase, liste de choix           | Texte simple                    | Dehors, les signes se verraient ; une phrase n'en a pas besoin |

## Ce que l'on fait

| Geste                   | Ce qui se passe                                                                           |
| ----------------------- | ----------------------------------------------------------------------------------------- |
| La barre                | Titre, gras, italique, liste, étapes, cases, citation, lien, tableau, code                |
| « / » en début de ligne | Les mêmes formes, par leur nom                                                            |
| « - », « 1. », « # »    | La forme se voit aussitôt ; Entrée continue la liste, Entrée sur un point vide la termine |
| Ctrl B, Ctrl I          | Gras, italique ; refait, le geste s'annule. Ctrl K reste la recherche                     |
| Coller                  | Une page garde sa mise en forme ; une adresse collée sur des mots en fait un lien         |
| « Markdown »            | Montre le texte exact, avec ses signes                                                    |
| Agrandir                | L'éditeur prend la fenêtre, Échap revient                                                 |

## Règles

| Situation                                 | Ce qui se passe                                                                     |
| ----------------------------------------- | ----------------------------------------------------------------------------------- |
| La ligne où l'on écrit                    | Ses signes se voient, pâles ; ailleurs ils sont cachés                              |
| Ouvrir puis enregistrer sans rien changer | Le texte est identique, au caractère près                                           |
| L'éditeur n'est pas encore chargé         | On écrit déjà dans une boîte simple ; rien n'est perdu quand il arrive              |
| Texte trop long                           | On le lit avant la limite ; au-delà on ne peut pas enregistrer, et rien n'est coupé |
| Texte obligatoire laissé vide             | Le navigateur le dit, comme pour les autres champs                                  |
| Qui n'a pas le droit de changer           | Lit le texte mis en forme, sans barre                                               |
| Tabulation                                | Passe au champ suivant : on ne reste pas prisonnier du texte                        |
| Texte venu de dehors                      | Dessiné par des éléments, jamais en HTML ; une image n'est que son nom              |

## Critères

1. Une compétence s'écrit avec la barre, « / » et les raccourcis ; enregistrée puis rouverte, elle est identique.
2. « Markdown » montre le texte exact, et y revenir ne change rien.
3. Coller une page garde titres, listes, tableau et liens ; aucun script ni image n'est gardé.
4. Une liste continue avec Entrée et se termine sur un point vide ; une case se coche.
5. Un message s'écrit mis en forme ; Entrée l'envoie, Maj Entrée va à la ligne, « @ » nomme, coller un fichier le joint,
   la dictée ajoute ses mots, le brouillon reste.
6. Une fiche, une équipe, un projet, un rôle et une attribution montrent leur texte mis en forme.
7. La réponse à un e-mail reste en texte simple.
8. Texte obligatoire vide ou trop long : on le lit et rien ne part. Qui ne peut pas changer lit seulement.
9. La politique de sécurité des pages reste fermée aux styles et scripts d'ailleurs ; aucune plainte du navigateur.
10. L'éditeur ne pèse pas sur l'ouverture : il est dans un fichier à part, chargé quand on écrit.
11. Tout se fait au clavier ; français, anglais, clair, sombre, ordinateur, tablette, téléphone : captures relues.
