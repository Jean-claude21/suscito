# 022 · views

## Pourquoi

La base garde tout, mais ne montre qu'une table, la même pour chaque question. Un plan de contenu se lit
en calendrier, un suivi en colonnes, des photos en galerie, un mois en chiffres. Sans cela, chacun
exporte vers un tableur et la base cesse d'être vraie.

## Qui vient, avec quelle question

| Personne                 | Sa question                             | Aujourd'hui              | Après                                                   |
| ------------------------ | --------------------------------------- | ------------------------ | ------------------------------------------------------- |
| Qui prépare les contenus | « Qu'est-ce qui sort cette semaine ? »  | Trier une table par date | Un calendrier ; déplacer une fiche change sa date       |
| Qui suit l'avancement    | « Qu'est-ce qui est bloqué, et où ? »   | Lire une colonne de mots | Des colonnes par étape ; on fait glisser                |
| Qui choisit les images   | « Laquelle va avec quoi ? »             | Ouvrir chaque fichier    | Une galerie, l'image dans la fiche                      |
| Qui dirige               | « Combien, par mois, par canal ? »      | Exporter                 | Un graphique et des chiffres, sur un tableau de bord    |
| Qui a peu de temps       | « Qu'est-ce qui m'attend, moi ? »       | Rien ne le dit           | Un champ « personne ou agent », et le filtre « moi »    |
| Un agent                 | « Quel est le total de ce mois ? »      | Lire toutes les fiches   | Demander le compte à la base                            |
| Qui administre           | « Vont-ils casser la vue des autres ? » | Sans objet               | Une vue est à tous ou à soi ; la changer ne touche rien |

## Ce qu'est une vue

Une vue est une question gardée : un modèle, un filtre, un ordre, et une forme. Elle ne copie rien :
corriger dans une vue corrige la fiche, avec son histoire et son retour en arrière.

| Forme      | Ce qu'il lui faut                  | Le geste qui change la fiche    |
| ---------- | ---------------------------------- | ------------------------------- |
| Table      | Rien                               | Ouvrir la fiche à côté          |
| Colonnes   | Un choix, une case ou un « qui »   | Déplacer vers une autre colonne |
| Calendrier | Une date                           | Déplacer vers un autre jour     |
| Frise      | Une date de début, une de fin      | Ouvrir la fiche à côté          |
| Galerie    | Une image, si le modèle en a       | Ouvrir la fiche à côté          |
| Graphique  | Une mesure, et de quoi la répartir | Ouvrir les fiches d'une part    |
| Chiffre    | Une mesure                         | Ouvrir les fiches comptées      |

Tout geste de déplacement a son équivalent au clavier et au doigt.

## Un tableau de bord

Des vues posées côte à côte, de tous les modèles que l'on voit. Il est à l'entreprise ou à une équipe,
qui le montre alors sur sa page.

## Deux nouveaux champs

- **Fichier** : une ou plusieurs images, un ou plusieurs documents, gardés avec la fiche.
- **Qui** : une personne ou un agent de l'entreprise.

## Les modules

| Module     | Ce qu'il apprend                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------- |
| `base`     | Compter, additionner, répartir par champ ou par période ; dates relatives ; les deux nouveaux champs    |
| `views`    | Les vues et les tableaux : leur forme, ce qui les rend valables, qui les voit. Il connaît `base`        |
| `displays` | Les écrans : table, colonnes, calendrier, frise, galerie, graphique, chiffre. Il connaît `ui` seulement |

## Critères

1. Une vue se crée, se change, se range et se retire, pour soi ou pour tous ; elle garde filtre, ordre et
   forme, et son adresse se partage.
2. Les sept formes montrent les mêmes fiches que le filtre, vérifié sur les mêmes données.
3. Déplacer une fiche dans les colonnes ou le calendrier, à la souris, au clavier et au doigt, change la
   fiche ; l'histoire le dit et on peut revenir en arrière. Si quelqu'un l'a changée entre-temps, rien
   n'est écrasé.
4. Les comptes viennent de la base, exacts au centime ; deux monnaies ne sont jamais additionnées, et ce
   qui est laissé de côté est dit.
5. Un champ ou un modèle caché ne se devine ni par une vue, ni par un compte, ni par un filtre. Une vue
   dont un champ a disparu le dit et s'ouvre quand même.
6. « Moi », « aujourd'hui », « cette semaine » et « ce mois » suivent la personne et le jour.
7. Un champ fichier reçoit une image et la montre dans la galerie ; un champ « qui » désigne une personne
   ou un agent, avec son visage.
8. Un tableau de bord réunit des vues de plusieurs modèles, s'arrange, et se met à jour sans recharger.
9. Un agent demande un compte au lieu de lire toutes les fiches, avec les mêmes droits.
10. Mille fiches : une vue s'ouvre en moins d'une seconde en local, et le navigateur n'en reçoit qu'une
    partie.
11. Ordinateur et téléphone, clair et sombre, français et anglais, sans débordement ; un graphique se lit
    aussi en table.

## Hors de cette spec

Une vue écrite par un agent dans la discussion (014). Des calculs entre champs. Une vue ouverte à
l'extérieur. Exporter et installer un ensemble de modèles et de vues (029).
