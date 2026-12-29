# 045 · Faire entrer un tableau, faire sortir ce que l'on voit

## Le besoin

Une entreprise arrive avec ses tableaux : clients, commandes, prestataires. Les recopier à la main décourage dès le premier
jour. À l'inverse, un comptable ou un partenaire demande « la liste des factures en retard » : il faut la lui donner telle
qu'on la voit, sur papier ou dans un tableur. Aujourd'hui on peut seulement sortir toute une table, avec des virgules qu'un
tableur français met dans une seule colonne, et des personnes écrites par leur identifiant.

## Ce que l'on obtient

1. **Importer un tableau** Excel (.xlsx), CSV, ou collé depuis un tableur, dans n'importe quelle table où l'on peut écrire.
   Suscito propose où va chaque colonne et montre, avant d'écrire, ce qui va se passer.
2. **Sans doublon** : une fiche déjà là est reconnue et mise à jour, jamais doublée. On choisit par quel champ, et si l'on veut
   garder celles qui sont là comme elles sont.
3. **Exporter ce qui est montré** : les mêmes fiches, dans le même ordre, avec les mêmes colonnes ; ou tous les champs.
4. **Imprimer la liste**, entière et propre, sur papier ou en PDF depuis le navigateur.

## Les règles

- Rien n'est écrit avant que l'on ait vu combien de fiches seront ajoutées, changées, laissées, et ce qui ne se lit pas.
- Une case illisible n'est jamais devinée : elle est dite avec sa ligne, et le reste de la fiche entre. Une fiche à qui il
  manque ce que la table exige n'entre pas, et c'est dit.
- Une case vide du tableau n'efface rien.
- Un choix inconnu peut être ajouté à la table, par qui l'administre. Une fiche liée inconnue peut être créée, par qui y a droit.
- Un import n'éveille aucun agent : mille lignes ne sont pas mille nouvelles.
- Un import se reprend d'un geste, et se lit dans l'historique avec le nom du fichier.
- Chacun n'importe que là où il peut écrire, n'exporte que ce qu'il voit.
- Le fichier est lu dans le navigateur : il n'est ni envoyé ailleurs, ni gardé.
- Une case exportée qui ressemble à une formule est désarmée.

## Ce qui n'en fait pas partie

Relire un tableau tous les jours depuis un service relié. Importer des fichiers joints ou des lignes de tableau dans une fiche.

## Réussi quand

1. Un .xlsx, un CSV à points-virgules, un CSV ancien (accents d'Excel) et un collage donnent les mêmes lignes.
2. Chaque colonne trouve son champ d'elle-même quand les noms se ressemblent ; on peut la changer ou l'écarter ; un exemple
   montre comment elle est lue.
3. Le bilan dit d'avance : nouvelles, mises à jour, inchangées, à corriger. Ce qui est écrit est ce qui était dit.
4. Importer deux fois le même fichier ne crée rien la seconde fois.
5. Dates, montants, nombres, oui et non, personnes, étapes et fiches liées sont lus comme on les écrit en français et en anglais.
6. Une date ambiguë se lit selon le reste de la colonne, et l'on peut choisir l'autre sens.
7. Un choix inconnu, une personne inconnue, une ligne sans nom sont dits avec leur ligne ; les choix et les fiches liées
   manquants peuvent être créés d'une case cochée.
8. Un geste reprend l'import ; aucun agent n'est réveillé.
9. L'export suit filtres, ordre et colonnes, s'ouvre en colonnes dans un tableur français, et se réimporte sans rien changer.
10. Imprimer donne toutes les fiches montrées, avec le titre, le filtre et la date, sans menu ni bouton.
11. Une personne qui lit seulement ne voit pas « Importer », et le serveur refuse ; les champs cachés n'entrent ni ne sortent.
12. Mille lignes : le bilan en moins de trois secondes, l'import avance à l'écran.
13. Français, anglais, clair, sombre, ordinateur, tablette, téléphone, clavier : captures relues.
