# 025 · agent-first

## Pourquoi

Cliquer sur un agent ouvre un formulaire de réglages. On vient pourtant lui parler, ou voir ce qu'il
sait et ce qu'il fait. Ses documents ne se voient nulle part, ses compétences sont des champs à remplir,
et rien ne réunit plusieurs agents qui travaillent au même but.

## Qui vient, avec quelle question

| Personne                           | Sa question en ouvrant                         | Aujourd'hui                                | Après                                                    |
| ---------------------------------- | ---------------------------------------------- | ------------------------------------------ | -------------------------------------------------------- |
| Le responsable, plusieurs produits | « Où en est l'équipe de ce produit ? »         | Aucune équipe, des agents en vrac          | La page de l'équipe : membres, en cours, produit         |
| Le responsable, qui règle          | « Que sait cet agent, avec quels documents ? » | Un long formulaire, documents invisibles   | Le panneau, à côté de la discussion                      |
| Le membre, au quotidien            | « Je reprends où j'en étais avec lui »         | Réglages, puis nouvelle discussion         | Sa dernière discussion s'ouvre                           |
| Le membre, au quotidien            | « Où est le document qu'il m'a rendu ? »       | Retrouver la bonne discussion              | « Ce qu'il a produit », dans le panneau et chez l'équipe |
| La personne qui lit seulement      | « Qui fait quoi ici ? »                        | Des noms dans la barre                     | La page « Équipes », lisible sans pouvoir modifier       |
| N'importe qui, au téléphone        | « Je veux écrire à cet agent »                 | Les agents ne sont pas dans la barre basse | Leurs visages en haut des discussions                    |

## Les écrans

| Écran                 | Décision                                                                                                        |
| --------------------- | --------------------------------------------------------------------------------------------------------------- |
| Barre de gauche       | Les équipes, chacune avec ses agents dessous ; puis les autres agents ; puis les personnes                      |
| Un agent              | Sa dernière discussion avec soi. Rien encore : on lui écrit, la discussion naît                                 |
| Le panneau            | À droite, ouvert sur grand écran ; plein écran au téléphone. Il montre le contenu, pas des liens vers des pages |
| Le panneau, onglets   | « Discussion » d'abord : ce qui est entré et sorti de ce chat. Puis l'agent : ce qu'il sait, ses réglages       |
| Fichiers              | Tous les fichiers et liens de l'entreprise, par genre, avec recherche, de qui, et d'où ils viennent             |
| Une discussion        | Même en-tête, même panneau                                                                                      |
| Équipes               | Toutes les équipes, tous les agents, toutes les personnes                                                       |
| Une équipe            | Son but, ses membres et ce qu'ils font, ses documents, ses compétences, ses attributions, ce qu'elle a produit  |
| Écrire une compétence | Une fenêtre large : on écrit un texte, pas un champ                                                             |

## Une équipe

Un nom, un but, des membres (agents et personnes), des compétences et des documents partagés. Un agent
de l'équipe reçoit son but, ses compétences, le nom et le rôle des autres agents, et peut lire ses
documents. Un agent peut être dans plusieurs équipes. Rien dans le moteur ne dit de quel métier il
s'agit.

## Critères

1. Cliquer sur un agent, partout, ouvre sa dernière discussion avec soi ; sinon une discussion vide où
   écrire suffit. Une discussion ouverte ne change jamais sous les yeux parce qu'une autre a bougé.
2. Le panneau a deux onglets. « Discussion » : images, documents et liens de ce chat, classés, chacun
   avec qui et quand, et le retour au message. L'agent : ce qui se passe, ce qu'il sait, compétences,
   attributions, ce qu'il a produit, discussions, réglages. On ne confond jamais les deux.
3. Un document déposé dans le panneau est lu par l'agent à sa prochaine réponse.
4. Une équipe se crée, se modifie, se supprime ; un agent supprimé la quitte.
5. Un agent d'une équipe reçoit le but, les compétences et les documents de l'équipe ; un agent hors de
   l'équipe ne les lit pas.
6. Un membre qui ne gère pas voit tout et ne modifie rien ; une autre entreprise ne voit rien.
7. Tout ce que l'ancienne page de réglages permettait reste possible.
8. Ordinateur et téléphone, clair et sombre, clavier, français et anglais, sans débordement.
9. En ligne : un vrai agent d'une équipe répond avec ce qui n'est écrit que dans un document et une
   compétence de l'équipe.

10. La page « Fichiers » montre tout ce qui a circulé, par genre ; on cherche par nom, on filtre par
    personne ou agent, et chaque fichier ramène à sa discussion ou à son dossier.

## Hors de cette spec

Parler à plusieurs, entre personnes, à une équipe entière (017). Les vues sur des données (022). Le bilan chiffré d'un agent (024).
