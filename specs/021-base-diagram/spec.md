# 021 — Le diagramme de la base

**Branche** : `021-base-diagram` | **Créée** : 2026-12-25 | **État** : fini

Demande de l'auteur : un espace où l'on voit le diagramme de la base, d'après les modèles déjà créés et les
liens entre eux.

## Récits

### Récit 1 — Comprendre ma base (P1)

1. **Étant donné** des modèles reliés, **quand** j'ouvre Base puis Diagramme, **alors** je vois chaque modèle,
   ses champs, et un trait du champ qui relie vers le modèle relié.
2. **Quand** je choisis un modèle, **alors** ses liens ressortent et je lis, en mots, ce qu'il cite, ce qui le
   cite, et quelles attributions s'en servent.

### Récit 2 — Le voir se construire (P1)

1. **Étant donné** le diagramme ouvert, **quand** une personne ou un agent ajoute un modèle ou un lien,
   **alors** il apparaît sans recharger.

### Récit 3 — Agir depuis le diagramme (P2)

1. **Quand** je choisis un modèle, **alors** je peux ouvrir ses fiches, ou changer ses champs si j'en ai le
   droit, et je reste sur le diagramme.

## Exigences

- **FR-001** : Le diagramme est calculé, jamais dessiné à la main ni enregistré.
- **FR-002** : Aucun trait ne passe derrière une boîte.
- **FR-003** : Tout ce que montre un trait se lit aussi en texte.
- **FR-004** : Aucun trait vers rien : le serveur refuse de supprimer un modèle cité par un autre.

## Critères et résultats

| N°  | Critère                                                                                       | État   |
| --- | --------------------------------------------------------------------------------------------- | ------ |
| 1   | Chaque lien d'une base d'essai a son trait, du bon champ vers le bon modèle                   | réussi |
| 2   | Aucun trait ne traverse une boîte : chaîne, retour, boucle, lien vers soi, base de 40 modèles | réussi |
| 3   | Choisir un modèle montre ses liens dans les deux sens et les attributions qui s'en servent    | réussi |
| 4   | Un modèle ajouté ailleurs apparaît sans recharger                                             | réussi |
| 5   | Changer un champ depuis le diagramme, puis y rester ; un lecteur ne le peut pas               | réussi |
| 6   | Base vide, un seul modèle, modèles sans lien : l'écran dit quoi faire                         | réussi |
| 7   | Clair, sombre, ordinateur, tablette, téléphone, clavier, français et anglais                  | réussi |

### Ce que les essais ont montré (2026-12-25)

- Calcul : 30 bases de 40 modèles reliés au hasard, plus chaîne, cercle, lien vers soi et modèles isolés.
  Aucun trait à travers une boîte, un trait par lien.
- Écran : `apps/web/e2e/base-diagram.test.ts` et `look.test.ts`, dans un vrai Chrome.
- La première version plaçait un modèle loin de ce qui le cite. Il est maintenant juste à sa droite.

### Pas essayé

Un lecteur d'écran ; un autre navigateur que Chrome ; une base de plus de 40 modèles à l'écran.
