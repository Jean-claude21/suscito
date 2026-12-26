# 014 · Intelligent UI

## Le besoin

Un agent ne sait que parler. Pour demander une date, trois prix et un choix, il écrit une longue question,
et la personne tape une longue réponse. Pour montrer des chiffres, il dessine un tableau de texte.
Il doit pouvoir poser devant la personne la bonne pièce : un formulaire à remplir, un tableau à corriger,
une liste à trier. La personne agit dedans, et l'agent repart de sa version.

## Ce que la personne obtient

1. Une question arrive avec sa pièce, déjà remplie de ce que l'agent sait. Elle corrige, puis valide.
2. Dans une réponse, un agent montre un tableau, un graphique ou des étapes au lieu de les raconter.
3. Un accord offre d'autres issues que oui ou non : un e-mail préparé peut être gardé en brouillon.

## Le catalogue

| Pièce     | Montrer | Demander | Ce que la personne fait                                           |
| --------- | ------- | -------- | ----------------------------------------------------------------- |
| `form`    |         | oui      | Remplit des champs, de tous les genres de la base                 |
| `choices` |         | oui      | Prend une ou plusieurs options, avec une explication ou une image |
| `table`   | oui     | oui      | Corrige des cases ; colonnes calculées et totaux suivent          |
| `steps`   | oui     | oui      | Retire, déplace, ajoute une étape                                 |
| `slots`   |         | oui      | Prend un moment parmi ceux proposés                               |
| `text`    | oui     | oui      | Corrige un texte sur place                                        |
| `chart`   | oui     |          | Lit une valeur, voit les nombres                                  |
| `picture` | oui     | oui      | Pose des repères sur une image du dossier et dit quoi changer     |

Un fichier et un accord existent déjà dans la discussion. Le canevas libre et l'écran d'un outil extérieur
(cadre isolé) viendront avec les outils, en 012.

## Règles

- L'agent envoie une **description**, jamais du code. Elle est vérifiée par le serveur ; une description
  fausse lui revient avec la raison, et rien n'est montré.
- Ce que la personne rend est vérifié par la même description : une réponse impossible est refusée.
- Un calcul est fait par le module, jamais par l'agent : colonnes calculées et totaux.
- Aucun métier, aucune adresse, aucun texte de l'application dans le module.
- Une pièce venue d'une version plus récente ou abîmée ne casse pas la discussion : elle est dite illisible.

## Critères

1. Chacune des huit pièces est décrite par un agent, vérifiée, dessinée, et sa réponse revient à l'agent.
2. Une description fausse (genre inconnu, clé en double, calcul sur une colonne absente, image d'un autre
   dossier) est refusée avec sa raison, et rien n'apparaît.
3. Une réponse impossible (option absente, champ obligatoire vide, colonne non modifiable changée) est
   refusée par le serveur, même envoyée sans l'écran.
4. Le total d'un tableau suit la correction pendant la frappe, et l'agent reçoit le même total, exact.
5. L'agent reprend avec la version de la personne, et sait ce qu'elle a changé.
6. « Garder en brouillon » : rien ne part, le texte corrigé devient un document du dossier, et l'agent
   n'est pas réveillé comme si l'e-mail était parti.
7. Clavier seul, lecteur d'écran, français et anglais, clair et sombre, 1360, 1024 et 390 px : aucun
   débordement, aucune erreur dans la console.
8. La même description se dessine avec les couleurs de l'application qui la reçoit ; la CI refuse un mot
   de métier et un import interdit dans les deux modules.
9. En ligne, un vrai agent demande par une pièce quand on le lui demande avec des mots ordinaires, cinq fois
   sur cinq, et utilise la réponse.
