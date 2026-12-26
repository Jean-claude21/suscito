# Plan : 022-views

## Le moteur `base`

- **Deux champs** : `file` (`multiple`, `pictures` : seulement des images) et `who` (`multiple`). Leur
  valeur est un identifiant que le module ne connaît pas. L'application donne `outside`, qui dit si ces
  identifiants existent pour celui qui écrit ; elle attache les fichiers à la fiche au même moment.
- **Conditions** : `from` et `until` (bornes comprises) en plus de `over` et `under`. Une date accepte
  `today`, `week`, `month`, `year` et un décalage (`today+7`). Un champ `who` accepte `me`. Le jour et la
  personne viennent de la demande (`now`, `me`), jamais de l'horloge du serveur seule.
- **`summary`** : un modèle, un filtre, une mesure (`count`, `sum`, `average`, `min`, `max`), au plus deux
  répartitions (un champ, et un pas pour une date : jour, semaine, mois, trimestre, année). Une fiche à
  plusieurs choix compte dans chacun. La réponse dit le total, et ce qui est laissé de côté (autre
  monnaie, groupes au-delà de la limite). Un champ caché est inconnu.

## Le module `views`

`packages/views` connaît `core` et `base`. Deux tables : `views` et `boards`, avec les mêmes règles de
base de données que le reste ; une vue privée n'existe que pour son auteur (`kete_viewer()`).

- `View` : nom, modèle, forme, filtre, ordre, champs montrés, et ce que la forme demande (`by`, `start`,
  `end`, `cover`, `measure`, `step`, `split`, `draw`).
- `Board` : nom, équipe facultative, cases ordonnées (`view`, largeur de 1 à 4).
- `problems(view, model)` : ce qui manque pour que la forme tienne. À l'écriture c'est un refus ; à la
  lecture c'est une phrase, et la vue s'ouvre en table.

## Le module `displays`

`packages/displays` connaît `ui`, et des autres seulement leurs types. Chaque forme reçoit les fiches, les
champs, et des gestes (`onOpen`, `onMove`). Aucune ne va chercher ses données.

- Les graphiques sont du SVG tracé ici : barres et courbes, une à six couleurs vérifiées dans les deux
  thèmes, une étiquette au survol et au clavier, et la table derrière chacun.
- Déplacer : le pointeur pour la souris, un appui long au doigt, et un menu « Déplacer vers » pour tous.

## Les écrans

| Écran                       | Ce qu'il devient                                                                   |
| --------------------------- | ---------------------------------------------------------------------------------- |
| `/base/$model?view=`        | Les vues du modèle en onglets, le filtre et l'ordre au-dessus, la forme en dessous |
| `?record=`                  | La fiche s'ouvre à côté, sans quitter la vue ; la page entière reste               |
| `/boards`, `/boards/$board` | Les tableaux de bord                                                               |
| Page d'une équipe           | Son tableau, s'il existe                                                           |

Les vues et tableaux se mettent à jour par la ligne ouverte, comme les fiches : rien n'interroge à
intervalles.

## Ce qui peut mal tourner

| Risque                                                | Parade                                                                |
| ----------------------------------------------------- | --------------------------------------------------------------------- |
| Deviner un champ caché par un compte                  | `summary` passe par le même filtre que `list`, essayé champ par champ |
| Écraser le geste d'un autre en déplaçant              | Le déplacement porte la version lue                                   |
| Une colonne de mille fiches                           | Chaque colonne lit sa page ; son nombre vient de `summary`            |
| Une vue dont le champ est parti                       | Dit au-dessus, ouverte en table                                       |
| Un fichier d'une discussion privée mis dans une fiche | Il devient visible de qui voit la fiche : dit avant d'enregistrer     |
