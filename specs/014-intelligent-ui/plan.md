# Plan : 014-intelligent-ui

## Deux modules

- `pieces` (connaît `core` et `base`) : la description de chaque pièce, `readPiece` (vérifie), `settle`
  (vérifie ce que la personne rend), `worked` (colonnes et totaux calculés, exacts), `inWords` (ce que
  l'agent lit ensuite). Aucune base de données.
- `intelligent-ui`, écrans (connaît `ui`, lit les types de `pieces`) : `<Piece>` dessine, garde la version
  en cours et la rend. Les champs d'un formulaire, un fichier et un graphique sont dessinés par ce que
  l'application lui prête.

Les deux calculent les totaux par la même règle ; un essai commun le prouve sur les mêmes cas.

## `work`

- `ask_person` accepte une `piece`. La demande la garde ; `answer` la vérifie avec `settle` et la rend à
  l'agent dans sa reprise, avec ce qui a changé.
- `show` : un message de l'agent qui porte une pièce (`messages.piece`). Il ne réveille personne.
- Une action peut déclarer d'autres issues (`others`). La personne en prend une : l'action est faite
  ainsi, et le fait publié porte ce nom, jamais `_done`.

## Application

- `send_message` déclare `draft` : le texte devient un document du dossier.
- La carte d'une demande et un message de la discussion dessinent la pièce.
