# 023 · Les règles de la base

**Branche** : `023-base-rules` · **Décision produit** : P-25

## Pourquoi

Une base ne vaut que si l'on peut la croire. Des agents et des personnes y écrivent en même temps :
deux fiches pour le même client, une fin avant son début, un devis accepté sans montant. Aujourd'hui,
un champ dit sa sorte et s'il est obligatoire, rien de plus. Celui qui dessine un modèle doit pouvoir
dire ce qui doit rester vrai, dans ses mots, et le voir tenir pour tout le monde.

## Ce qu'on peut faire

1. Dire qu'un champ est **unique** : deux fiches n'ont jamais la même valeur.
2. Écrire une **règle** : une phrase, ce qu'il faut, et si besoin quand elle s'applique. Elle se
   compose avec les mêmes conditions qu'un filtre, et peut comparer deux champs.
3. Voir tout de suite, sur les vraies fiches, combien ne la respectent pas, et lesquelles.
4. Une écriture qui casse une règle est refusée en entier, avec la phrase écrite par la personne.
   Un agent reçoit la phrase et les conditions : il se corrige.

## Critères d'acceptation

1. Deux fiches n'ont jamais la même valeur d'un champ unique, même écrites au même instant. Les
   majuscules, les espaces en trop et la façon d'écrire un téléphone ne trompent pas.
2. Le refus nomme la fiche qui a déjà cette valeur.
3. Rendre unique un champ qui a déjà des doublons est refusé, et les doublons sont montrés.
4. Une règle tient à la création et quand un champ qu'elle nomme change. Une vieille fiche qui ne la
   respecte pas reste lisible et modifiable ailleurs.
5. Une règle avec « seulement si » ne demande rien quand la condition n'est pas remplie. Un champ
   vide ne casse une règle que si elle demande qu'il soit rempli.
6. Une règle compare deux champs : une date à une date, un nombre à un nombre.
7. Tout passe par la même porte : l'écran, les outils d'un agent, l'assistant du dehors, une
   proposition acceptée, un essai à blanc, un retour en arrière pour l'unicité.
8. Pendant qu'on écrit une règle, l'écran dit combien de vraies fiches ne la respectent pas, et en
   nomme. Rien n'est enregistré.
9. Un agent lit les règles d'un modèle, et peut en proposer ; une personne décide en les voyant.
10. Les règles suivent une application que l'on donne ou que l'on reçoit.
11. Quelqu'un à qui un champ est caché ne lit pas la règle qui le nomme ; elle tient quand même.
12. En ligne, un vrai agent refusé par une règle se corrige, et ne crée pas de doublon.

## Hors de cette spec

Du code dans une règle. Des règles entre deux modèles : un lien et son existence suffisent aujourd'hui.
